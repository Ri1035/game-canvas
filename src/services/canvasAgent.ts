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
  type NodeCategory
} from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import { getLayoutedNodes } from '../utils/autoLayout';
import { isGroupNode, sortNodesParentsFirst, ungroupAndRemoveGroup } from '../utils/groupUtils';
import {
  hasPatchMutations,
  sanitizePatch,
  type CanvasPatch,
  type PatchBlockInput
} from './patchParser';

export {
  AGENT_SYSTEM_PROMPT,
  extractJsonPatch,
  hasPatchMutations,
  sanitizePatch,
  type AgentPatchEnvelope,
  type CanvasPatch,
  type CreateEdgePatch,
  type CreateNodePatch,
  type PatchBlockInput,
  type UpdateNodePatch
} from './patchParser';
export {
  buildTaskPromptMarkdown,
  buildTaskPromptPackage,
  estimatePromptTokens,
  lintProject,
  serializeCanvasContext,
  type LintIssue,
  type PromptTokenStats,
  type TaskPromptMode,
  type TaskPromptPackage
} from './projectLinter';

const uid = () => Math.random().toString(36).slice(2, 9);

const VALID_CATEGORIES = new Set<string>(Object.keys(NODE_TYPE_META));
const VALID_STATUSES = new Set<string>(Object.keys(DEV_STATUS_META));

export interface PatchApplyStats {
  createdNodes: number;
  updatedNodes: number;
  deletedNodes: number;
  createdEdges: number;
  deletedEdges: number;
  skippedLocked: number;
  layouted: boolean;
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
export function applyCanvasPatch(rawPatch: CanvasPatch): PatchApplyStats {
  const patch = sanitizePatch(rawPatch);
  const stats: PatchApplyStats = {
    createdNodes: 0,
    updatedNodes: 0,
    deletedNodes: 0,
    createdEdges: 0,
    deletedEdges: 0,
    skippedLocked: 0,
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
    const skippedIds = new Set<string>();
    patch.delete_nodes.forEach(ref => {
      const id = aliasToNodeId.get(ref);
      const target = id ? nodes.find(n => n.id === id) : undefined;
      if (!id || !target) return;
      if (target.data.locked) {
        if (!skippedIds.has(id)) {
          skippedIds.add(id);
          stats.skippedLocked += 1;
        }
        return;
      }
      removedIds.add(id);
    });
    const before = nodes.length;
    // 分组框先解散（子节点还原为画布绝对坐标），避免子节点残留指向已删除父节点的 parentId
    removedIds.forEach(id => {
      const target = nodes.find(n => n.id === id);
      if (target && isGroupNode(target)) nodes = ungroupAndRemoveGroup(nodes, id);
    });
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
      if (node.data.portalTarget) return;
      if (node.data.locked) {
        stats.skippedLocked += 1;
        return;
      }
      if (isGroupNode(node)) {
        // 分组框仅允许改名，不接受类型/状态/内容块变更
        const nextTitle = upd.title?.trim();
        if (nextTitle) {
          nodes[idx] = { ...node, data: { ...node.data, title: nextTitle, updatedAt: now } };
          stats.updatedNodes += 1;
        }
        return;
      }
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

  // 5. Create edges (reject group containers as edge endpoints)
  if (patch.create_edges?.length) {
    patch.create_edges.forEach(spec => {
      const sourceId = aliasToNodeId.get(spec.source);
      const targetId = aliasToNodeId.get(spec.target);
      if (!sourceId || !targetId || sourceId === targetId) return;
      const srcNode = nodes.find(n => n.id === sourceId);
      const dstNode = nodes.find(n => n.id === targetId);
      if (!srcNode || !dstNode || isGroupNode(srcNode) || isGroupNode(dstNode)) return;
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

  // 6. Auto layout & preserve parent-before-child ordering
  if (patch.auto_layout) {
    const dir = patch.auto_layout === 'TB' ? 'TB' : 'LR';
    nodes = getLayoutedNodes(nodes, edges, dir);
    stats.layouted = true;
  }
  nodes = sortNodesParentsFirst(nodes);

  const validNodeIds = new Set(nodes.map(n => n.id));
  const validEdgeIds = new Set(edges.map(e => e.id));

  useProjectStore.setState(s => ({
    project: {
      ...s.project,
      canvases: s.project.canvases.map(c =>
        c.id === s.project.activeCanvasId ? { ...c, nodes, edges } : c
      ),
      updatedAt: now
    },
    selectedNodeId: s.selectedNodeId && validNodeIds.has(s.selectedNodeId) ? s.selectedNodeId : null,
    selectedEdgeId: s.selectedEdgeId && validEdgeIds.has(s.selectedEdgeId) ? s.selectedEdgeId : null,
    dirty: true
  }));

  return stats;
}
