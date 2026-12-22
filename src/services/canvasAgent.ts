import { addEdge } from '@xyflow/react';
import { deepClone } from '../utils/clone';
import {
  DEV_STATUS_META,
  EDGE_TEMPLATES,
  NODE_TYPE_META,
  type ContentBlock,
  type DevStatus,
  type GameEdge,
  type GameNode,
  type NodeCategory,
  type ProjectData
} from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import { getLayoutedNodes } from '../utils/autoLayout';

const uid = () => Math.random().toString(36).slice(2, 9);

const VALID_CATEGORIES = new Set<string>(Object.keys(NODE_TYPE_META));
const VALID_STATUSES = new Set<string>(Object.keys(DEV_STATUS_META));

export interface PatchBlockInput {
  kind: 'markdown' | 'table';
  title?: string;
  content?: string;
  columns?: string[];
  rows?: string[][];
}

export interface CreateNodePatch {
  tempId?: string;
  category?: string;
  title: string;
  shortId?: string;
  status?: string;
  position?: { x: number; y: number };
  blocks?: PatchBlockInput[];
  ports?: { side: 'in' | 'out'; label: string }[];
}

export interface UpdateNodePatch {
  target: string;
  title?: string;
  category?: string;
  status?: string;
  appendBlocks?: PatchBlockInput[];
  replaceMarkdown?: { title?: string; content: string };
  appendTableRows?: { tableTitle?: string; rows: string[][] };
}

export interface CreateEdgePatch {
  source: string;
  target: string;
  label?: string;
  templateId?: string;
}

export interface CanvasPatch {
  create_nodes?: CreateNodePatch[];
  update_nodes?: UpdateNodePatch[];
  delete_nodes?: string[];
  create_edges?: CreateEdgePatch[];
  delete_edges?: string[];
  auto_layout?: boolean | 'LR' | 'TB';
}

export interface AgentPatchEnvelope {
  reply: string;
  patch: CanvasPatch;
}

export interface PatchApplyStats {
  createdNodes: number;
  updatedNodes: number;
  deletedNodes: number;
  createdEdges: number;
  deletedEdges: number;
  layouted: boolean;
}

export interface LintIssue {
  id: string;
  severity: 'warn' | 'error';
  code: 'orphan' | 'dead_end_ui' | 'broken_edge' | 'broken_portal' | 'duplicate_short_id' | 'empty_node';
  message: string;
  canvasId: string;
  canvasName: string;
  nodeId?: string;
  shortId?: string;
}

function toSafeCategory(value: string | undefined): NodeCategory {
  if (value && VALID_CATEGORIES.has(value)) return value as NodeCategory;
  return 'note';
}

function toSafeStatus(value: string | undefined): DevStatus {
  if (value && VALID_STATUSES.has(value)) return value as DevStatus;
  return 'draft';
}

function allocateShortId(usedIds: Set<string>, category: NodeCategory, preferred?: string): string {
  const cleanPref = preferred?.trim();
  if (cleanPref && !usedIds.has(cleanPref)) {
    usedIds.add(cleanPref);
    return cleanPref;
  }
  const prefix = NODE_TYPE_META[category].prefix;
  let num = 1;
  while (usedIds.has(`${prefix}-${String(num).padStart(2, '0')}`)) {
    num += 1;
  }
  const allocated = `${prefix}-${String(num).padStart(2, '0')}`;
  usedIds.add(allocated);
  return allocated;
}

function buildContentBlocks(inputs: PatchBlockInput[] | undefined): ContentBlock[] {
  if (!Array.isArray(inputs)) return [];
  const blocks: ContentBlock[] = [];
  inputs.forEach(item => {
    if (item.kind === 'table' && Array.isArray(item.columns) && item.columns.length > 0) {
      const colCount = item.columns.length;
      const rows = Array.isArray(item.rows)
        ? item.rows.map(r => Array.from({ length: colCount }, (_, i) => String(r?.[i] ?? '')))
        : [];
      blocks.push({
        id: uid(),
        kind: 'table',
        title: item.title?.trim() || '数据表',
        columns: item.columns.map(c => String(c)),
        rows
      });
    } else if (item.kind === 'markdown') {
      blocks.push({
        id: uid(),
        kind: 'markdown',
        title: item.title?.trim() || '说明',
        content: String(item.content ?? '')
      });
    }
  });
  return blocks;
}

export function extractJsonPatch(rawText: string): AgentPatchEnvelope {
  const stripped = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  const tryParse = (candidate: string): AgentPatchEnvelope | null => {
    try {
      const obj = JSON.parse(candidate) as Partial<AgentPatchEnvelope> & {
        create_nodes?: CreateNodePatch[];
        update_nodes?: UpdateNodePatch[];
        delete_nodes?: string[];
        create_edges?: CreateEdgePatch[];
        delete_edges?: string[];
        auto_layout?: boolean | 'LR' | 'TB';
      };
      if (!obj || typeof obj !== 'object') return null;
      if (obj.patch && typeof obj.patch === 'object') {
        return {
          reply: typeof obj.reply === 'string' && obj.reply.trim() ? obj.reply.trim() : '已应用画布修改。',
          patch: obj.patch
        };
      }
      if (
        Array.isArray(obj.create_nodes) ||
        Array.isArray(obj.update_nodes) ||
        Array.isArray(obj.delete_nodes) ||
        Array.isArray(obj.create_edges) ||
        Array.isArray(obj.delete_edges) ||
        obj.auto_layout !== undefined
      ) {
        return {
          reply: typeof obj.reply === 'string' && obj.reply.trim() ? obj.reply.trim() : '已应用画布修改。',
          patch: {
            create_nodes: obj.create_nodes,
            update_nodes: obj.update_nodes,
            delete_nodes: obj.delete_nodes,
            create_edges: obj.create_edges,
            delete_edges: obj.delete_edges,
            auto_layout: obj.auto_layout
          }
        };
      }
      return {
        reply: typeof obj.reply === 'string' ? obj.reply.trim() : stripped,
        patch: {}
      };
    } catch {
      return null;
    }
  };

  // 1. Direct JSON parse
  const direct = tryParse(stripped);
  if (direct) return direct;

  // 2. Fenced JSON code blocks
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(stripped)) !== null) {
    const parsed = tryParse(match[1].trim());
    if (parsed) return parsed;
  }

  // 3. Balanced brace scan fallback
  const firstBrace = stripped.indexOf('{');
  if (firstBrace !== -1) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = firstBrace; i < stripped.length; i++) {
      const ch = stripped[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          const parsed = tryParse(stripped.slice(firstBrace, i + 1));
          if (parsed) return parsed;
          break;
        }
      }
    }
  }

  return { reply: stripped || '（模型未返回有效内容）', patch: {} };
}

export function hasPatchMutations(patch: CanvasPatch): boolean {
  return Boolean(
    (patch.create_nodes && patch.create_nodes.length > 0) ||
    (patch.update_nodes && patch.update_nodes.length > 0) ||
    (patch.delete_nodes && patch.delete_nodes.length > 0) ||
    (patch.create_edges && patch.create_edges.length > 0) ||
    (patch.delete_edges && patch.delete_edges.length > 0) ||
    Boolean(patch.auto_layout)
  );
}

const NODE_EST_W = 340;
const NODE_EST_H = 260;
const NODE_GAP = 64;

function estimateNodeHeight(node: GameNode): number {
  if (node.measured?.height) return node.measured.height;
  let h = 110;
  for (const b of node.data.blocks) {
    if (b.kind === 'markdown') {
      const lineCount = Math.min(8, Math.max(2, b.content.split('\n').length));
      h += 44 + lineCount * 18;
    } else if (b.kind === 'table') {
      const shownRows = Math.min(4, b.rows.length);
      h += 56 + shownRows * 24;
    } else if (b.kind === 'image') {
      h += b.collapsed ? 48 : 180;
    }
  }
  h += node.data.ports.length * 24;
  return Math.max(NODE_EST_H, Math.min(560, h));
}

export function findFreeNodePosition(
  existingNodes: GameNode[],
  indexHint = 0
): { x: number; y: number } {
  const overlaps = (x: number, y: number): boolean =>
    existingNodes.some(n => {
      const nw = n.measured?.width ?? NODE_EST_W;
      const nh = estimateNodeHeight(n);
      return (
        x < n.position.x + nw + NODE_GAP &&
        x + NODE_EST_W + NODE_GAP > n.position.x &&
        y < n.position.y + nh + NODE_GAP &&
        y + NODE_EST_H + NODE_GAP > n.position.y
      );
    });

  const startCol = indexHint % 3;
  const startRow = Math.floor(indexHint / 3);
  for (let row = startRow; row < startRow + 20; row++) {
    for (let col = row === startRow ? startCol : 0; col < 4; col++) {
      const cx = 80 + col * (NODE_EST_W + NODE_GAP + 40);
      const cy = 120 + row * (NODE_EST_H + NODE_GAP + 80);
      if (!overlaps(cx, cy)) return { x: cx, y: cy };
    }
  }

  const maxBottom = existingNodes.reduce(
    (acc, n) => Math.max(acc, n.position.y + estimateNodeHeight(n)),
    60
  );
  return {
    x: 80 + (indexHint % 3) * (NODE_EST_W + NODE_GAP + 40),
    y: maxBottom + NODE_GAP + 20
  };
}

/**
 * Applies a batch of graph patches onto the active canvas as a single undoable transaction.
 */
export function applyCanvasPatch(patch: CanvasPatch): PatchApplyStats {
  const stats: PatchApplyStats = {
    createdNodes: 0,
    updatedNodes: 0,
    deletedNodes: 0,
    createdEdges: 0,
    deletedEdges: 0,
    layouted: false
  };
  if (!hasPatchMutations(patch)) return stats;

  const store = useProjectStore.getState();
  const activeCanvas = store.project.canvases.find(c => c.id === store.project.activeCanvasId);
  if (!activeCanvas) return stats;

  // Enforce single atomic undo snapshot before any batch mutation
  store.pushHistory();

  const now = new Date().toISOString();
  const usedShortIds = new Set<string>();
  store.project.canvases.forEach(c => c.nodes.forEach(n => usedShortIds.add(n.data.shortId)));

  let nodes: GameNode[] = activeCanvas.nodes.map(n => deepClone(n));
  let edges: GameEdge[] = activeCanvas.edges.map(e => deepClone(e));

  const aliasToNodeId = new Map<string, string>();
  const registerNodeAliases = (node: GameNode, tempId?: string) => {
    aliasToNodeId.set(node.id, node.id);
    aliasToNodeId.set(node.data.shortId, node.id);
    if (tempId) aliasToNodeId.set(tempId, node.id);
  };
  nodes.forEach(n => registerNodeAliases(n));

  // 1. Delete edges
  if (patch.delete_edges?.length) {
    const targetEdgeSet = new Set(patch.delete_edges);
    const before = edges.length;
    edges = edges.filter(e => {
      if (targetEdgeSet.has(e.id)) return false;
      const srcNode = nodes.find(n => n.id === e.source);
      const dstNode = nodes.find(n => n.id === e.target);
      const key = `${srcNode?.data.shortId ?? e.source}->${dstNode?.data.shortId ?? e.target}`;
      return !targetEdgeSet.has(key);
    });
    stats.deletedEdges = before - edges.length;
  }

  // 2. Delete nodes (and attached edges) — protect locked red-line nodes
  if (patch.delete_nodes?.length) {
    const removedIds = new Set<string>();
    patch.delete_nodes.forEach(ref => {
      const id = aliasToNodeId.get(ref);
      const target = id ? nodes.find(n => n.id === id) : undefined;
      if (id && target && !target.data.locked) removedIds.add(id);
    });
    const before = nodes.length;
    nodes = nodes.filter(n => !removedIds.has(n.id));
    edges = edges.filter(e => !removedIds.has(e.source) && !removedIds.has(e.target));
    stats.deletedNodes = before - nodes.length;
  }

  // 3. Create nodes
  if (patch.create_nodes?.length) {
    patch.create_nodes.forEach((spec, idx) => {
      const category = toSafeCategory(spec.category);
      const shortId = allocateShortId(usedShortIds, category, spec.shortId);
      const status = toSafeStatus(spec.status);
      const position = spec.position ?? findFreeNodePosition(nodes, idx);
      const node: GameNode = {
        id: `n_${uid()}`,
        type: 'gameNode',
        position,
        data: {
          shortId,
          title: spec.title?.trim() || `新节点 ${shortId}`,
          category,
          status,
          blocks: buildContentBlocks(spec.blocks),
          ports: Array.isArray(spec.ports)
            ? spec.ports.map(p => ({ id: `p_${uid()}`, side: p.side === 'in' ? 'in' : 'out', label: p.label }))
            : [],
          updatedAt: now
        }
      };
      nodes.push(node);
      registerNodeAliases(node, spec.tempId);
      stats.createdNodes += 1;
    });
  }

  // 4. Update nodes
  if (patch.update_nodes?.length) {
    patch.update_nodes.forEach(upd => {
      const nodeId = aliasToNodeId.get(upd.target);
      if (!nodeId) return;
      const idx = nodes.findIndex(n => n.id === nodeId);
      if (idx === -1) return;
      const node = nodes[idx];
      if (node.data.portalTarget || node.data.locked) return;
      let blocks = [...node.data.blocks];

      if (upd.replaceMarkdown) {
        const mdIdx = blocks.findIndex(b => b.kind === 'markdown');
        if (mdIdx !== -1) {
          const prev = blocks[mdIdx];
          if (prev.kind === 'markdown') {
            blocks[mdIdx] = {
              ...prev,
              title: upd.replaceMarkdown.title ?? prev.title,
              content: upd.replaceMarkdown.content
            };
          }
        } else {
          blocks.push({
            id: uid(),
            kind: 'markdown',
            title: upd.replaceMarkdown.title ?? '说明',
            content: upd.replaceMarkdown.content
          });
        }
      }

      if (upd.appendBlocks?.length) {
        blocks = [...blocks, ...buildContentBlocks(upd.appendBlocks)];
      }

      if (upd.appendTableRows?.rows?.length) {
        const targetIdx = upd.appendTableRows.tableTitle
          ? blocks.findIndex(b => b.kind === 'table' && b.title === upd.appendTableRows?.tableTitle)
          : blocks.findIndex(b => b.kind === 'table');
        if (targetIdx !== -1 && blocks[targetIdx].kind === 'table') {
          const tbl = blocks[targetIdx];
          const cols = tbl.columns.length;
          const appended = upd.appendTableRows.rows.map(r =>
            Array.from({ length: cols }, (_, ci) => String(r?.[ci] ?? ''))
          );
          blocks[targetIdx] = { ...tbl, rows: [...tbl.rows, ...appended] };
        }
      }

      nodes[idx] = {
        ...node,
        data: {
          ...node.data,
          title: upd.title?.trim() || node.data.title,
          category: upd.category ? toSafeCategory(upd.category) : node.data.category,
          status: upd.status ? toSafeStatus(upd.status) : node.data.status,
          blocks,
          updatedAt: now
        }
      };
      stats.updatedNodes += 1;
    });
  }

  // 5. Create edges
  if (patch.create_edges?.length) {
    patch.create_edges.forEach(spec => {
      const sourceId = aliasToNodeId.get(spec.source);
      const targetId = aliasToNodeId.get(spec.target);
      if (!sourceId || !targetId || sourceId === targetId) return;
      const tpl =
        (spec.templateId && EDGE_TEMPLATES.find(t => t.id === spec.templateId)) || EDGE_TEMPLATES[0];
      const newEdge: GameEdge = {
        id: `e_${uid()}`,
        source: sourceId,
        target: targetId,
        sourceHandle: 'default-out',
        targetHandle: 'default-in',
        label: spec.label ?? tpl.label,
        style: { stroke: tpl.color, strokeDasharray: tpl.dashed ? '5 5' : undefined },
        data: { templateId: tpl.id, dashed: Boolean(tpl.dashed), color: tpl.color }
      };
      edges = addEdge(newEdge, edges);
      stats.createdEdges += 1;
    });
  }

  // 6. Auto layout
  if (patch.auto_layout) {
    const dir = patch.auto_layout === 'TB' ? 'TB' : 'LR';
    nodes = getLayoutedNodes(nodes, edges, dir);
    stats.layouted = true;
  }

  useProjectStore.setState(s => ({
    project: {
      ...s.project,
      canvases: s.project.canvases.map(c =>
        c.id === s.project.activeCanvasId ? { ...c, nodes, edges } : c
      ),
      updatedAt: now
    },
    dirty: true
  }));

  return stats;
}

/**
 * Serializes current canvas context without image data URLs or placeholder filenames.
 */
export function serializeCanvasContext(project: ProjectData, selectedNodeId: string | null): string {
  const active = project.canvases.find(c => c.id === project.activeCanvasId) ?? project.canvases[0];
  if (!active) return '';

  const nodeMap = new Map<string, GameNode>(active.nodes.map(n => [n.id, n]));
  const lines: string[] = [
    `项目: ${project.name} (v${project.version})`,
    `当前画布: ${active.name} (${active.nodes.length} 节点, ${active.edges.length} 连线)`,
    `当前选中节点: ${selectedNodeId ? nodeMap.get(selectedNodeId)?.data.shortId ?? '无' : '无'}`,
    '',
    '节点清单:'
  ];

  active.nodes.forEach(n => {
    lines.push(`- [${n.data.shortId}] ${n.data.title} | type=${n.data.category} | status=${n.data.status}`);
    n.data.blocks.forEach(b => {
      if (b.kind === 'markdown') {
        const snippet = b.content.trim().slice(0, 600);
        lines.push(`  * 文本(${b.title || '说明'}): ${snippet.replace(/\n/g, ' / ')}`);
      } else if (b.kind === 'table') {
        lines.push(`  * 表格(${b.title}): 列=[${b.columns.join(', ')}], 行数=${b.rows.length}`);
        b.rows.slice(0, 12).forEach(r => lines.push(`    - [${r.join(' | ')}]`));
      }
      // Image blocks are deliberately excluded.
    });
  });

  if (active.edges.length > 0) {
    lines.push('', '连线清单:');
    active.edges.forEach(e => {
      const s = nodeMap.get(e.source)?.data.shortId ?? e.source;
      const t = nodeMap.get(e.target)?.data.shortId ?? e.target;
      lines.push(`- ${s} -> ${t}${e.label ? ` (${String(e.label)})` : ''}`);
    });
  }

  return lines.join('\n');
}

export function lintProject(project: ProjectData): LintIssue[] {
  const issues: LintIssue[] = [];
  const shortIdLocations = new Map<string, { canvasId: string; canvasName: string; nodeId: string }[]>();

  project.canvases.forEach(canvas => {
    const nodeIds = new Set(canvas.nodes.map(n => n.id));
    const inDeg = new Map<string, number>();
    const outDeg = new Map<string, number>();
    canvas.nodes.forEach(n => {
      inDeg.set(n.id, 0);
      outDeg.set(n.id, 0);
    });

    canvas.edges.forEach(edge => {
      const srcOk = nodeIds.has(edge.source);
      const dstOk = nodeIds.has(edge.target);
      if (!srcOk || !dstOk) {
        issues.push({
          id: `broken_${edge.id}`,
          severity: 'error',
          code: 'broken_edge',
          message: `发现断链连线 ${edge.id}（端点节点缺失）`,
          canvasId: canvas.id,
          canvasName: canvas.name
        });
        return;
      }
      outDeg.set(edge.source, (outDeg.get(edge.source) ?? 0) + 1);
      inDeg.set(edge.target, (inDeg.get(edge.target) ?? 0) + 1);
    });

    canvas.nodes.forEach(node => {
      const locs = shortIdLocations.get(node.data.shortId) ?? [];
      locs.push({ canvasId: canvas.id, canvasName: canvas.name, nodeId: node.id });
      shortIdLocations.set(node.data.shortId, locs);

      const ins = inDeg.get(node.id) ?? 0;
      const outs = outDeg.get(node.id) ?? 0;
      if (canvas.nodes.length > 1 && ins === 0 && outs === 0) {
        issues.push({
          id: `orphan_${node.id}`,
          severity: 'warn',
          code: 'orphan',
          message: `孤岛节点：没有任何输入或输出连线`,
          canvasId: canvas.id,
          canvasName: canvas.name,
          nodeId: node.id,
          shortId: node.data.shortId
        });
      }
      if (node.data.category === 'ui' && outs === 0) {
        issues.push({
          id: `dead_ui_${node.id}`,
          severity: 'warn',
          code: 'dead_end_ui',
          message: `UI 节点无输出跳转（可能是死胡同界面）`,
          canvasId: canvas.id,
          canvasName: canvas.name,
          nodeId: node.id,
          shortId: node.data.shortId
        });
      }
      if (node.data.portalTarget) {
        const srcCanvas = project.canvases.find(c => c.id === node.data.portalTarget?.canvasId);
        const srcNode = srcCanvas?.nodes.find(n => n.id === node.data.portalTarget?.nodeId);
        if (!srcNode) {
          issues.push({
            id: `broken_portal_${node.id}`,
            severity: 'error',
            code: 'broken_portal',
            message: '跨画布代理指向的源节点已被删除或移动',
            canvasId: canvas.id,
            canvasName: canvas.name,
            nodeId: node.id,
            shortId: node.data.shortId
          });
        }
        return;
      }
      const hasTextOrTable = node.data.blocks.some(
        b =>
          (b.kind === 'markdown' && b.content.trim().length > 0) ||
          (b.kind === 'table' && b.columns.length > 0)
      );
      if (!hasTextOrTable) {
        issues.push({
          id: `empty_${node.id}`,
          severity: 'warn',
          code: 'empty_node',
          message: `节点缺少可导出的文字或表格规格`,
          canvasId: canvas.id,
          canvasName: canvas.name,
          nodeId: node.id,
          shortId: node.data.shortId
        });
      }
    });
  });

  shortIdLocations.forEach((locs, shortId) => {
    if (locs.length > 1) {
      locs.forEach(loc => {
        issues.push({
          id: `dup_${shortId}_${loc.nodeId}`,
          severity: 'error',
          code: 'duplicate_short_id',
          message: `重复短 ID（共出现 ${locs.length} 次），可能影响导出锚点`,
          canvasId: loc.canvasId,
          canvasName: loc.canvasName,
          nodeId: loc.nodeId,
          shortId
        });
      });
    }
  });

  return issues;
}

/**
 * Generates an implementation brief Markdown document for the selected node (or whole active canvas).
 * Strictly omits image blocks and placeholder filenames.
 */
export function buildTaskPromptMarkdown(project: ProjectData, selectedNodeId: string | null): string {
  const active = project.canvases.find(c => c.id === project.activeCanvasId) ?? project.canvases[0];
  if (!active) return '# 施工任务包 (TASK_PROMPT)\n\n_当前无可用画布_\n';

  const nodeMap = new Map<string, GameNode>(active.nodes.map(n => [n.id, n]));
  const targets =
    selectedNodeId && nodeMap.has(selectedNodeId)
      ? [nodeMap.get(selectedNodeId)!]
      : active.nodes;

  const lines: string[] = [
    `# ${project.name} — 施工任务包 (TASK_PROMPT)`,
    '',
    `- **Version**: ${project.version}`,
    `- **Canvas**: ${active.name}`,
    `- **Scope**: ${targets.length} 个节点`,
    `- **GeneratedAt**: ${new Date().toISOString()}`,
    '',
    '## 目标节点与规格详情',
    ''
  ];

  const allNodesByShortId = new Map<string, { canvasName: string; node: GameNode }>();
  project.canvases.forEach(c => {
    c.nodes.forEach(n => {
      if (!n.data.portalTarget) {
        allNodesByShortId.set(n.data.shortId, { canvasName: c.name, node: n });
      }
    });
  });

  const referencedShortIds = new Set<string>();
  const collectRefs = (text: string) => {
    const matches = text.matchAll(/(?<![\w.])@([A-Za-z0-9_-]+)(?::[^\s,;，；)]+)?/g);
    for (const m of matches) {
      if (m[1]) referencedShortIds.add(m[1]);
    }
  };

  targets.forEach(node => {
    const incoming = active.edges
      .filter(e => e.target === node.id)
      .map(e => {
        const s = nodeMap.get(e.source);
        return s ? `${s.data.shortId} ${s.data.title}${e.label ? ` (${String(e.label)})` : ''}` : e.source;
      });
    const outgoing = active.edges
      .filter(e => e.source === node.id)
      .map(e => {
        const t = nodeMap.get(e.target);
        if (t?.data.portalTarget) {
          const srcC = project.canvases.find(c => c.id === t.data.portalTarget?.canvasId);
          const srcN = srcC?.nodes.find(n => n.id === t.data.portalTarget?.nodeId);
          if (srcN) referencedShortIds.add(srcN.data.shortId);
          return srcN
            ? `${t.data.shortId} → ${srcN.data.shortId} ${srcN.data.title}${e.label ? ` (${String(e.label)})` : ''}`
            : `${t.data.shortId} (失效代理)`;
        }
        return t ? `${t.data.shortId} ${t.data.title}${e.label ? ` (${String(e.label)})` : ''}` : e.target;
      });

    lines.push(
      `### [${node.data.shortId}] ${node.data.title}`,
      '',
      `- **类型**: ${NODE_TYPE_META[node.data.category]?.label ?? node.data.category}`,
      `- **状态**: ${DEV_STATUS_META[node.data.status]?.label ?? node.data.status}`,
      ...(node.data.locked ? [`- **红线约束**: ⚠️ 已锁定为红线规格，禁止私自降级或删减`] : []),
      `- **上游输入**: ${incoming.length ? incoming.join(' ; ') : '无'}`,
      `- **下游输出**: ${outgoing.length ? outgoing.join(' ; ') : '无'}`,
      ''
    );

    node.data.blocks.forEach(block => {
      if (block.kind === 'markdown') {
        collectRefs(block.content);
        if (block.title) lines.push(`#### ${block.title}`, '');
        lines.push(block.content.trim() || '_（空文本）_', '');
      } else if (block.kind === 'table' && block.columns.length > 0) {
        if (block.title) lines.push(`#### ${block.title}`, '');
        const safe = (v: string) => (v ?? '').replace(/\|/g, '\\|').replace(/\n/g, '<br>');
        lines.push(`| ${block.columns.map(safe).join(' | ')} |`);
        lines.push(`| ${block.columns.map(() => '---').join(' | ')} |`);
        block.rows.forEach(r => {
          r.forEach(cell => collectRefs(cell ?? ''));
          lines.push(`| ${block.columns.map((_, i) => safe(r[i] ?? '')).join(' | ')} |`);
        });
        lines.push('');
      }
    });
  });

  // Expand referenced @shortId & proxy target context (capped at 12 rows per table, excluding images)
  const targetShortIds = new Set(targets.map(t => t.data.shortId));
  const extraRefs = Array.from(referencedShortIds)
    .filter(id => !targetShortIds.has(id) && allNodesByShortId.has(id));

  if (extraRefs.length > 0) {
    lines.push('## 关联引用上下文 (@ref / 代理源节点)', '');
    extraRefs.forEach(refId => {
      const hit = allNodesByShortId.get(refId)!;
      lines.push(`### [${hit.node.data.shortId}] ${hit.node.data.title}（${hit.canvasName}）`, '');
      hit.node.data.blocks.forEach(block => {
        if (block.kind === 'markdown' && block.content.trim()) {
          const preview = block.content.trim().slice(0, 400);
          lines.push(`> ${preview.replace(/\n/g, '\n> ')}`, '');
        } else if (block.kind === 'table' && block.columns.length > 0) {
          if (block.title) lines.push(`#### ${block.title}（共 ${block.rows.length} 行）`, '');
          const safe = (v: string) => (v ?? '').replace(/\|/g, '\\|').replace(/\n/g, '<br>');
          lines.push(`| ${block.columns.map(safe).join(' | ')} |`);
          lines.push(`| ${block.columns.map(() => '---').join(' | ')} |`);
          block.rows.slice(0, 12).forEach(r => {
            lines.push(`| ${block.columns.map((_, i) => safe(r[i] ?? '')).join(' | ')} |`);
          });
          if (block.rows.length > 12) {
            lines.push(`| _...其余 ${block.rows.length - 12} 行见导出规格包_ |`);
          }
          lines.push('');
        }
      });
    });
  }

  lines.push(
    '## 实现与验收检查清单',
    '',
    '- [ ] 覆盖全部上游输入参数校验与空状态处理',
    '- [ ] 按表格字段定义完成数据结构与边界值约束',
    '- [ ] 确保下游输出跳转与事件触发完整连通',
    '- [ ] 运行项目构建与自动化测试确认无回归',
    ''
  );

  return lines.join('\n').trim() + '\n';
}

export const AGENT_SYSTEM_PROMPT = `你是 节点地图-KOKA 游戏策划画布的内置协作助手。
请根据用户指令和当前画布上下文，**只输出一个合法的 JSON 对象**（不要添加多余前缀或解释文字），格式如下：
{
  "reply": "简短中文总结本次建议或修改要点",
  "patch": {
    "create_nodes": [
      {
        "tempId": "tmp_1",
        "category": "flow | ui | mechanic | character | data_table | lore | level | quest | vfx_audio | note",
        "title": "节点标题",
        "status": "draft",
        "blocks": [
          { "kind": "markdown", "title": "说明", "content": "..." },
          { "kind": "table", "title": "参数表", "columns": ["列名1", "列名2"], "rows": [["v1", "v2"]] }
        ]
      }
    ],
    "update_nodes": [
      {
        "target": "已有节点的 shortId 或 id",
        "title": "可选新标题",
        "appendBlocks": [],
        "replaceMarkdown": { "title": "可选", "content": "可选替换内容" },
        "appendTableRows": { "tableTitle": "可选表名", "rows": [["v1", "v2"]] }
      }
    ],
    "delete_nodes": [],
    "create_edges": [
      { "source": "shortId 或 tempId", "target": "shortId 或 tempId", "label": "连线标签", "templateId": "flow_jump | data_input | trigger_event | condition_branch | ui_action | ref_link" }
    ],
    "delete_edges": [],
    "auto_layout": "LR"
  }
}
规则：
1. 若只需要回答或数值验算报告且不改动已有节点，可将 patch 设为空对象 {}，在 reply 中给出清晰结论；也可新建一个 note 节点写入报告。
2. 禁止在 JSON 中包含任何图片 URL、base64 或占位文件名。
3. 同一批创建并用 create_edges 互连的节点请务必使用唯一的 tempId。`;
