import {
  DEV_STATUS_META,
  NODE_TYPE_META,
  type GameNode,
  type ProjectData
} from '../types/schema';
import { renderMarkdownTable } from '../utils/markdownExporter';

export interface LintIssue {
  id: string;
  severity: 'warn' | 'error';
  code:
    | 'orphan'
    | 'dead_end_ui'
    | 'broken_edge'
    | 'broken_portal'
    | 'broken_ref'
    | 'duplicate_short_id'
    | 'empty_node';
  message: string;
  canvasId: string;
  canvasName: string;
  nodeId?: string;
  shortId?: string;
}

// Strict uppercase short-ID pattern (e.g. @DATA-03, @PTR-DATA-03) so engine annotations like @export or emails never trigger false positives.
const STRICT_REF_PATTERN = /(?<![\w.])@([A-Z][A-Z0-9_]*-\d+[A-Za-z0-9_-]*)(?::[^\s,;，；)]+)?/g;
const GENERAL_REF_PATTERN = /(?<![\w.])@([A-Za-z0-9_-]+)(?::[^\s,;，；)]+)?/g;

function stripCodeSpans(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ');
}

function collectStrictShortIdRefs(text: string, out: Set<string>): void {
  const cleaned = stripCodeSpans(text);
  for (const m of cleaned.matchAll(STRICT_REF_PATTERN)) {
    if (m[1]) out.add(m[1]);
  }
}

/**
 * Serializes current canvas context without image data URLs or placeholder filenames.
 * Includes locked red-line and portal indicators so models respect protected specs.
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
    const flags: string[] = [];
    if (n.data.locked) flags.push('locked=true');
    if (n.data.portalTarget) {
      const srcC = project.canvases.find(c => c.id === n.data.portalTarget?.canvasId);
      const srcN = srcC?.nodes.find(sn => sn.id === n.data.portalTarget?.nodeId);
      flags.push(`portalTo=${srcN?.data.shortId ?? 'broken'}`);
    }
    const suffix = flags.length ? ` | ${flags.join(' | ')}` : '';
    lines.push(`- [${n.data.shortId}] ${n.data.title} | type=${n.data.category} | status=${n.data.status}${suffix}`);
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
  const allShortIds = new Set<string>();

  project.canvases.forEach(canvas => {
    canvas.nodes.forEach(node => {
      allShortIds.add(node.data.shortId);
    });
  });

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
          message: '孤岛节点：没有任何输入或输出连线',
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
          message: 'UI 节点无输出跳转（可能是死胡同界面）',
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
          message: '节点缺少可导出的文字或表格规格',
          canvasId: canvas.id,
          canvasName: canvas.name,
          nodeId: node.id,
          shortId: node.data.shortId
        });
      }

      // Check dangling @SHORT-ID references inside markdown text and table cells
      const refs = new Set<string>();
      node.data.blocks.forEach(b => {
        if (b.kind === 'markdown' && b.content) {
          collectStrictShortIdRefs(b.content, refs);
        } else if (b.kind === 'table') {
          b.rows.forEach(row => {
            row.forEach(cell => {
              if (cell) collectStrictShortIdRefs(cell, refs);
            });
          });
        }
      });
      refs.forEach(refId => {
        if (!allShortIds.has(refId)) {
          issues.push({
            id: `broken_ref_${node.id}_${refId}`,
            severity: 'warn',
            code: 'broken_ref',
            message: `引用了不存在的短 ID：@${refId}`,
            canvasId: canvas.id,
            canvasName: canvas.name,
            nodeId: node.id,
            shortId: node.data.shortId
          });
        }
      });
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
    for (const m of text.matchAll(GENERAL_REF_PATTERN)) {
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
      ...(node.data.locked ? ['- **红线约束**: ⚠️ 已锁定为红线规格，禁止私自降级或删减'] : []),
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
        block.rows.forEach(r => r.forEach(cell => collectRefs(cell ?? '')));
        lines.push(renderMarkdownTable(block.columns, block.rows), '');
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
          lines.push(renderMarkdownTable(block.columns, block.rows, 12), '');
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
