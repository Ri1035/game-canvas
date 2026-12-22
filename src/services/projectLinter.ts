import {
  DEV_STATUS_META,
  NODE_TYPE_META,
  type CanvasPage,
  type GameNode,
  type ProjectData,
  type TableBlock
} from '../types/schema';
import { computeProjectDelta, renderMarkdownTable } from '../utils/markdownExporter';
import { isGroupNode } from '../utils/groupUtils';

export interface LintIssue {
  id: string;
  severity: 'warn' | 'error';
  code:
    | 'orphan'
    | 'dead_end_ui'
    | 'broken_edge'
    | 'broken_portal'
    | 'broken_ref'
    | 'broken_row_ref'
    | 'duplicate_short_id'
    | 'duplicate_table_key'
    | 'empty_table_key'
    | 'empty_node';
  message: string;
  canvasId: string;
  canvasName: string;
  nodeId?: string;
  shortId?: string;
}

export interface PromptTokenStats {
  chars: number;
  lines: number;
  estimatedTokens: number;
}

export type TaskPromptMode = 'auto' | 'delta';

export interface TaskPromptPackage {
  markdown: string;
  stats: PromptTokenStats;
  mode: TaskPromptMode;
  scopeLabel: string;
  changedCount: number;
  removedCount: number;
  hasBaseline: boolean;
}

// Strict uppercase short-ID pattern (e.g. @DATA-03, @DATA-03:fireball, @PTR-DATA-03)
// so engine annotations like @export or emails never trigger false positives.
const STRICT_REF_PATTERN = /(?<![\w.])@([A-Z][A-Z0-9_-]*-\d+[A-Za-z0-9_-]*)(?::([^\s,;，；、。！？()（）[\]【】"'`“”‘’<>]+))?/g;
const GENERAL_REF_PATTERN = /(?<![\w.])@([A-Za-z0-9_-]+)(?::[^\s,;，；、。！？()（）[\]【】"'`“”‘’<>]+)?/g;

function stripCodeSpans(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ');
}

function collectStrictRefs(
  text: string,
  shortIdsOut: Set<string>,
  rowRefsOut: Map<string, { shortId: string; rowKey: string }>
): void {
  const cleaned = stripCodeSpans(text);
  for (const m of cleaned.matchAll(STRICT_REF_PATTERN)) {
    const shortId = m[1];
    const rowKey = m[2];
    if (shortId) {
      shortIdsOut.add(shortId);
      if (rowKey) {
        rowRefsOut.set(`${shortId}:${rowKey}`, { shortId, rowKey });
      }
    }
  }
}

/**
 * Pure local character / line / mixed CJK+ASCII token estimator (zero external dependencies).
 * Counts CJK characters at ~1 token each and non-CJK text at ~3.8 chars/token.
 */
export function estimatePromptTokens(text: string): PromptTokenStats {
  if (!text) return { chars: 0, lines: 0, estimatedTokens: 0 };
  const chars = text.length;
  const lines = text.split(/\r?\n/).length;
  let cjkCount = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      cjkCount += 1;
    }
  }
  const nonCjkCount = chars - cjkCount;
  const estimatedTokens = Math.max(1, Math.ceil(cjkCount + nonCjkCount / 3.8));
  return { chars, lines, estimatedTokens };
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
    if (isGroupNode(n)) return;
    const flags: string[] = [];
    if (n.parentId) {
      const parentGrp = nodeMap.get(n.parentId);
      if (parentGrp && isGroupNode(parentGrp)) flags.push(`group=${parentGrp.data.title}`);
    }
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
  const allNodesByShortId = new Map<string, GameNode>();

  project.canvases.forEach(canvas => {
    canvas.nodes.forEach(node => {
      if (isGroupNode(node)) return;
      allShortIds.add(node.data.shortId);
      if (!allNodesByShortId.has(node.data.shortId) || !node.data.portalTarget) {
        allNodesByShortId.set(node.data.shortId, node);
      }
    });
  });

  const resolveTablesForShortId = (shortId: string): TableBlock[] => {
    const target = allNodesByShortId.get(shortId);
    if (!target) return [];
    let resolved = target;
    if (target.data.portalTarget) {
      const srcCanvas = project.canvases.find(c => c.id === target.data.portalTarget?.canvasId);
      const srcNode = srcCanvas?.nodes.find(n => n.id === target.data.portalTarget?.nodeId);
      if (!srcNode) return [];
      resolved = srcNode;
    }
    return resolved.data.blocks.filter((b): b is TableBlock => b.kind === 'table' && b.columns.length > 0);
  };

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

    const contentNodes = canvas.nodes.filter(n => !isGroupNode(n));
    contentNodes.forEach(node => {
      const locs = shortIdLocations.get(node.data.shortId) ?? [];
      locs.push({ canvasId: canvas.id, canvasName: canvas.name, nodeId: node.id });
      shortIdLocations.set(node.data.shortId, locs);

      const ins = inDeg.get(node.id) ?? 0;
      const outs = outDeg.get(node.id) ?? 0;
      if (contentNodes.length > 1 && ins === 0 && outs === 0) {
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

      // Check table primary key hygiene (column 0 duplicates / missing key on non-empty rows)
      node.data.blocks.forEach(b => {
        if (b.kind !== 'table' || b.columns.length === 0 || b.rows.length === 0) return;
        const tableLabel = b.title.trim() || '未命名表格';
        const keyCounts = new Map<string, number>();
        const emptyKeyRows: number[] = [];

        b.rows.forEach((row, rIdx) => {
          const hasAnyCell = row.some(cell => (cell ?? '').trim().length > 0);
          if (!hasAnyCell) return;
          const key = (row[0] ?? '').trim();
          if (!key) {
            emptyKeyRows.push(rIdx + 1);
          } else {
            keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
          }
        });

        if (emptyKeyRows.length > 0) {
          const rowPreview =
            emptyKeyRows.slice(0, 4).join('、') + (emptyKeyRows.length > 4 ? '…' : '');
          issues.push({
            id: `empty_key_${node.id}_${b.id}`,
            severity: 'warn',
            code: 'empty_table_key',
            message: `表格「${tableLabel}」有 ${emptyKeyRows.length} 行缺少第 1 列主键（第 ${rowPreview} 行）`,
            canvasId: canvas.id,
            canvasName: canvas.name,
            nodeId: node.id,
            shortId: node.data.shortId
          });
        }

        keyCounts.forEach((count, key) => {
          if (count > 1) {
            issues.push({
              id: `dup_key_${node.id}_${b.id}_${key}`,
              severity: 'warn',
              code: 'duplicate_table_key',
              message: `表格「${tableLabel}」第 1 列存在重复主键 "${key}"（共 ${count} 次）`,
              canvasId: canvas.id,
              canvasName: canvas.name,
              nodeId: node.id,
              shortId: node.data.shortId
            });
          }
        });
      });

      // Check dangling @SHORT-ID and @SHORT-ID:rowKey references inside markdown text and table cells
      const refs = new Set<string>();
      const rowRefs = new Map<string, { shortId: string; rowKey: string }>();
      node.data.blocks.forEach(b => {
        if (b.kind === 'markdown' && b.content) {
          collectStrictRefs(b.content, refs, rowRefs);
        } else if (b.kind === 'table') {
          b.rows.forEach(row => {
            row.forEach(cell => {
              if (cell) collectStrictRefs(cell, refs, rowRefs);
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

      rowRefs.forEach(({ shortId: refShortId, rowKey }) => {
        if (!allShortIds.has(refShortId)) return;
        const targetTables = resolveTablesForShortId(refShortId);
        const keySet = new Set<string>();
        targetTables.forEach(tbl => {
          tbl.rows.forEach(r => {
            const k = (r[0] ?? '').trim();
            if (k) keySet.add(k);
          });
        });
        if (!keySet.has(rowKey)) {
          issues.push({
            id: `broken_row_ref_${node.id}_${refShortId}_${rowKey}`,
            severity: 'warn',
            code: 'broken_row_ref',
            message: `引用了不存在的表格行键：@${refShortId}:${rowKey}`,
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
 * Generates an implementation brief Markdown document with token budget stats.
 * - mode = 'auto' (default): selected node, or whole active canvas.
 * - mode = 'delta': only nodes added or modified since `project.lastExportSnapshot` across all canvases.
 * Strictly omits image blocks and placeholder filenames.
 */
export function buildTaskPromptPackage(
  project: ProjectData,
  selectedNodeId: string | null,
  options?: { mode?: TaskPromptMode }
): TaskPromptPackage {
  const mode: TaskPromptMode = options?.mode ?? 'auto';
  const active = project.canvases.find(c => c.id === project.activeCanvasId) ?? project.canvases[0];
  if (!active) {
    const emptyMd = '# 施工任务包 (TASK_PROMPT)\n\n_当前无可用画布_\n';
    return {
      markdown: emptyMd,
      stats: estimatePromptTokens(emptyMd),
      mode,
      scopeLabel: '空项目',
      changedCount: 0,
      removedCount: 0,
      hasBaseline: false
    };
  }

  const delta = computeProjectDelta(project);
  const changedSet = new Set<string>([...delta.addedShortIds, ...delta.modifiedShortIds]);
  const addedSet = new Set<string>(delta.addedShortIds);

  type TargetEntry = { canvas: CanvasPage; node: GameNode; changeTag?: '新增' | '修改' };
  let targets: TargetEntry[] = [];
  let scopeLabel = '';
  let fallbackNotice: string | null = null;

  const activeContentNodes = active.nodes.filter(n => !isGroupNode(n));
  if (mode === 'delta') {
    if (!delta.hasBaseline) {
      const nodeMap = new Map<string, GameNode>(activeContentNodes.map(n => [n.id, n]));
      const fallbackNodes =
        selectedNodeId && nodeMap.has(selectedNodeId) ? [nodeMap.get(selectedNodeId)!] : activeContentNodes;
      targets = fallbackNodes.map(node => ({ canvas: active, node }));
      scopeLabel = `增量回退（无历史导出基线，导出 ${targets.length} 个节点）`;
      fallbackNotice =
        '当前项目尚未执行过「导出 MD」建立基线快照，本次已回退导出当前选中节点 / 当前画布全部节点；执行一次「导出 MD」后即可按增量差异精准导出。';
    } else {
      project.canvases.forEach(c => {
        c.nodes.forEach(n => {
          if (isGroupNode(n)) return;
          if (changedSet.has(n.data.shortId)) {
            targets.push({
              canvas: c,
              node: n,
              changeTag: addedSet.has(n.data.shortId) ? '新增' : '修改'
            });
          }
        });
      });
      scopeLabel = `增量变更（新增 ${delta.addedShortIds.length} / 修改 ${delta.modifiedShortIds.length} / 删除 ${delta.removedEntries.length}）`;
    }
  } else {
    const nodeMap = new Map<string, GameNode>(activeContentNodes.map(n => [n.id, n]));
    const selectedRaw = selectedNodeId ? active.nodes.find(n => n.id === selectedNodeId) : undefined;
    let autoNodes: GameNode[];
    if (selectedRaw && isGroupNode(selectedRaw)) {
      const groupMembers = activeContentNodes.filter(n => n.parentId === selectedRaw.id);
      autoNodes = groupMembers.length > 0 ? groupMembers : activeContentNodes;
      scopeLabel = `${autoNodes.length} 个节点（分组：${selectedRaw.data.title}）`;
    } else {
      autoNodes =
        selectedNodeId && nodeMap.has(selectedNodeId) ? [nodeMap.get(selectedNodeId)!] : activeContentNodes;
      scopeLabel = `${autoNodes.length} 个节点（${active.name}）`;
    }
    targets = autoNodes.map(node => ({ canvas: active, node }));
  }

  const headerLines: string[] = [
    `# ${project.name} — 施工任务包 (TASK_PROMPT)`,
    '',
    `- **Version**: ${project.version}`,
    `- **Mode**: ${mode === 'delta' ? '增量变更 (CHANGES)' : '选中节点 / 当前画布'}`,
    `- **Canvas**: ${mode === 'delta' && delta.hasBaseline ? '全项目增量范围' : active.name}`,
    `- **Scope**: ${scopeLabel}`,
    `- **GeneratedAt**: ${new Date().toISOString()}`
  ];

  const bodyLines: string[] = [''];

  if (fallbackNotice) {
    bodyLines.push(`> ${fallbackNotice}`, '');
  }

  if (mode === 'delta' && delta.hasBaseline && delta.removedEntries.length > 0) {
    bodyLines.push('## 已删除节点（请检查并清理对应实现）', '');
    delta.removedEntries.forEach(entry => {
      bodyLines.push(`- [删除] \`${entry.shortId}\` ${entry.title}（原所在：${entry.canvasName}）`);
    });
    bodyLines.push('');
  }

  if (mode === 'delta' && delta.hasBaseline && targets.length === 0 && delta.removedEntries.length === 0) {
    bodyLines.push(
      '## 增量变更状态',
      '',
      '相对上次「导出 MD」快照，当前项目未检测到节点新增、修改或删除。如需导出全量规格，请使用「导出施工包」。',
      ''
    );
  } else if (targets.length > 0) {
    bodyLines.push('## 目标节点与规格详情', '');
  }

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

  targets.forEach(({ canvas, node, changeTag }) => {
    const canvasNodeMap = new Map<string, GameNode>(canvas.nodes.map(n => [n.id, n]));
    const incoming = canvas.edges
      .filter(e => e.target === node.id)
      .map(e => {
        const s = canvasNodeMap.get(e.source);
        return s ? `${s.data.shortId} ${s.data.title}${e.label ? ` (${String(e.label)})` : ''}` : e.source;
      });
    const outgoing = canvas.edges
      .filter(e => e.source === node.id)
      .map(e => {
        const t = canvasNodeMap.get(e.target);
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

    const changeBadge = changeTag ? ` (${changeTag})` : '';
    bodyLines.push(
      `### [${node.data.shortId}] ${node.data.title}${changeBadge}`,
      '',
      `- **画布**: ${canvas.name}`,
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
        if (block.title) bodyLines.push(`#### ${block.title}`, '');
        bodyLines.push(block.content.trim() || '_（空文本）_', '');
      } else if (block.kind === 'table' && block.columns.length > 0) {
        if (block.title) bodyLines.push(`#### ${block.title}`, '');
        block.rows.forEach(r => r.forEach(cell => collectRefs(cell ?? '')));
        bodyLines.push(renderMarkdownTable(block.columns, block.rows), '');
      }
    });
  });

  // Expand referenced @shortId & proxy target context (capped at 12 rows per table, excluding images)
  const targetShortIds = new Set(targets.map(t => t.node.data.shortId));
  const extraRefs = Array.from(referencedShortIds)
    .filter(id => !targetShortIds.has(id) && allNodesByShortId.has(id));

  if (extraRefs.length > 0) {
    bodyLines.push('## 关联引用上下文 (@ref / 代理源节点)', '');
    extraRefs.forEach(refId => {
      const hit = allNodesByShortId.get(refId)!;
      bodyLines.push(`### [${hit.node.data.shortId}] ${hit.node.data.title}（${hit.canvasName}）`, '');
      hit.node.data.blocks.forEach(block => {
        if (block.kind === 'markdown' && block.content.trim()) {
          const preview = block.content.trim().slice(0, 400);
          bodyLines.push(`> ${preview.replace(/\n/g, '\n> ')}`, '');
        } else if (block.kind === 'table' && block.columns.length > 0) {
          if (block.title) bodyLines.push(`#### ${block.title}（共 ${block.rows.length} 行）`, '');
          bodyLines.push(renderMarkdownTable(block.columns, block.rows, 12), '');
        }
      });
    });
  }

  bodyLines.push(
    '## 实现与验收检查清单',
    '',
    '- [ ] 覆盖全部上游输入参数校验与空状态处理',
    '- [ ] 按表格字段定义完成数据结构与边界值约束',
    '- [ ] 确保下游输出跳转与事件触发完整连通',
    '- [ ] 运行项目构建与自动化测试确认无回归',
    ''
  );

  const draft = [...headerLines, ...bodyLines].join('\n').trim() + '\n';
  const preStats = estimatePromptTokens(draft);
  const budgetLine = `- **Budget**: ${preStats.chars} 字符 / 约 ${preStats.estimatedTokens} tokens`;
  const markdown = [...headerLines, budgetLine, ...bodyLines].join('\n').trim() + '\n';
  const stats = estimatePromptTokens(markdown);

  return {
    markdown,
    stats,
    mode,
    scopeLabel,
    changedCount: delta.hasBaseline ? changedSet.size : targets.length,
    removedCount: delta.removedEntries.length,
    hasBaseline: delta.hasBaseline
  };
}

/**
 * Backward-compatible string wrapper around `buildTaskPromptPackage`.
 */
export function buildTaskPromptMarkdown(
  project: ProjectData,
  selectedNodeId: string | null,
  options?: { mode?: TaskPromptMode }
): string {
  return buildTaskPromptPackage(project, selectedNodeId, options).markdown;
}
