import {
  DEV_STATUS_META,
  NODE_TYPE_META,
  type CanvasPage,
  type ExportSnapshotEntry,
  type GameNode,
  type ProjectData
} from '../types/schema';
import { isGroupNode } from './groupUtils';

function simpleHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

const WINDOWS_RESERVED_NAME = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;
const MERMAID_RESERVED_IDS = new Set(['end', 'subgraph', 'class', 'click', 'style', 'linkstyle']);

export function makeUniqueFileName(name: string, used: Set<string>): string {
  let base = name.replace(/[<>:"/\\|?*\s]+/g, '_').replace(/^\.+|\.+$/g, '') || 'canvas';
  if (WINDOWS_RESERVED_NAME.test(base)) {
    base = `_${base}`;
  }
  let candidate = `${base}.md`;
  let idx = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base}_${idx}.md`;
    idx += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export function toMermaidId(shortId: string, fallback: string): string {
  const cleaned = shortId.replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+/, '');
  const base = cleaned || fallback.replace(/[^A-Za-z0-9_]/g, '_') || 'NODE';
  if (/^[0-9]/.test(base) || MERMAID_RESERVED_IDS.has(base.toLowerCase())) {
    return `n_${base}`;
  }
  return base;
}

export function escapeMermaid(text: string): string {
  return text
    .replace(/"/g, "'")
    .replace(/`/g, "'")
    .replace(/\|/g, '/')
    .replace(/</g, '＜')
    .replace(/>/g, '＞')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

export function renderMarkdownTable(columns: string[], rows: string[][], maxRows?: number): string {
  if (!columns.length) return '';
  const safe = (v: string) => (v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
  const header = `| ${columns.map(safe).join(' | ')} |`;
  const sep = `| ${columns.map(() => '---').join(' | ')} |`;
  const limit = typeof maxRows === 'number' && maxRows > 0 ? maxRows : rows.length;
  const shown = rows.slice(0, limit);
  const body = shown.map(r => `| ${columns.map((_, i) => safe(r[i] ?? '')).join(' | ')} |`);
  if (rows.length > limit) {
    body.push(`| _...其余 ${rows.length - limit} 行见导出规格包_ |`);
  }
  return [header, sep, ...body].join('\n');
}

function buildNodeMarkdown(
  node: GameNode,
  canvas: CanvasPage,
  nodeMap: Map<string, GameNode>,
  allCanvases: CanvasPage[]
): string {
  const { shortId, title, category, status, blocks, portalTarget } = node.data;
  const typeLabel = NODE_TYPE_META[category]?.label ?? category;
  const statusLabel = DEV_STATUS_META[status]?.label ?? status;

  const incoming = canvas.edges
    .filter(e => e.target === node.id)
    .map(e => {
      const src = nodeMap.get(e.source);
      const lbl = e.label ? ` (${String(e.label)})` : '';
      return src ? `${src.data.shortId} ${src.data.title}${lbl}` : e.source;
    });

  const outgoing = canvas.edges
    .filter(e => e.source === node.id)
    .map(e => {
      const dst = nodeMap.get(e.target);
      const lbl = e.label ? ` (${String(e.label)})` : '';
      return dst ? `${dst.data.shortId} ${dst.data.title}${lbl}` : e.target;
    });

  if (portalTarget) {
    const srcCanvas = allCanvases.find(c => c.id === portalTarget.canvasId);
    const srcNode = srcCanvas?.nodes.find(n => n.id === portalTarget.nodeId);
    const refText = srcNode
      ? `${srcCanvas?.name ?? portalTarget.canvasId} / ${srcNode.data.shortId} ${srcNode.data.title}`
      : `失效引用 (${portalTarget.nodeId})`;
    return [
      `<!-- node:${shortId} -->`,
      `## [${shortId}] ${srcNode?.data.title ?? title} (代理传送门)`,
      '',
      `- **ID**: \`${shortId}\``,
      `- **Type**: ${typeLabel}`,
      `- **PortalTo**: ${refText}`,
      `- **Canvas**: ${canvas.name}`,
      `- **Inputs**: ${incoming.length ? incoming.join(' ; ') : 'None'}`,
      `- **Outputs**: ${outgoing.length ? outgoing.join(' ; ') : 'None'}`
    ].join('\n');
  }

  const parentGroup = node.parentId ? nodeMap.get(node.parentId) : undefined;
  const groupName = parentGroup && isGroupNode(parentGroup) ? parentGroup.data.title : null;

  const lines: string[] = [
    `<!-- node:${shortId} -->`,
    `## [${shortId}] ${title}`,
    '',
    `- **ID**: \`${shortId}\``,
    `- **Type**: ${typeLabel}`,
    `- **Status**: ${statusLabel}`,
    ...(groupName ? [`- **Group**: ${groupName}`] : []),
    ...(node.data.locked ? [`- **Locked**: true (红线规格，禁止私自降级)`] : []),
    `- **Canvas**: ${canvas.name}`,
    `- **Inputs**: ${incoming.length ? incoming.join(' ; ') : 'None'}`,
    `- **Outputs**: ${outgoing.length ? outgoing.join(' ; ') : 'None'}`,
    ''
  ];

  blocks.forEach(block => {
    if (block.kind === 'markdown') {
      if (block.title) lines.push(`### ${block.title}`, '');
      lines.push(block.content.trim() || '_（空文本）_', '');
    } else if (block.kind === 'table') {
      if (block.title) lines.push(`### ${block.title}`, '');
      lines.push(renderMarkdownTable(block.columns, block.rows), '');
    }
    // Image blocks and filename placeholders are excluded from Markdown exports.
  });

  return lines.join('\n').trim();
}

export interface AgentExportResult {
  files: Record<string, string>;
  newSnapshot: Record<string, ExportSnapshotEntry>;
  changedSummary: { added: string[]; modified: string[]; removed: string[] };
}

export interface ProjectDeltaSummary {
  hasBaseline: boolean;
  addedShortIds: string[];
  modifiedShortIds: string[];
  removedEntries: ExportSnapshotEntry[];
}

/**
 * Computes added/modified/removed nodes against `project.lastExportSnapshot`
 * using the exact same Markdown hashing rules as `buildAgentExportPackage`.
 */
export function computeProjectDelta(project: ProjectData): ProjectDeltaSummary {
  const prev = project.lastExportSnapshot;
  const hasBaseline = Boolean(prev && Object.keys(prev).length > 0);
  const currentHashes = new Map<string, string>();

  project.canvases.forEach(canvas => {
    const nodeMap = new Map<string, GameNode>(canvas.nodes.map(n => [n.id, n]));
    canvas.nodes.forEach(node => {
      if (isGroupNode(node)) return;
      const md = buildNodeMarkdown(node, canvas, nodeMap, project.canvases);
      currentHashes.set(node.data.shortId, simpleHash(md));
    });
  });

  if (!hasBaseline || !prev) {
    return {
      hasBaseline: false,
      addedShortIds: Array.from(currentHashes.keys()),
      modifiedShortIds: [],
      removedEntries: []
    };
  }

  const addedShortIds: string[] = [];
  const modifiedShortIds: string[] = [];
  const removedEntries: ExportSnapshotEntry[] = [];

  for (const [shortId, hash] of currentHashes.entries()) {
    if (!prev[shortId]) {
      addedShortIds.push(shortId);
    } else if (prev[shortId].hash !== hash) {
      modifiedShortIds.push(shortId);
    }
  }
  for (const [shortId, entry] of Object.entries(prev)) {
    if (!currentHashes.has(shortId)) {
      removedEntries.push(entry);
    }
  }

  return { hasBaseline: true, addedShortIds, modifiedShortIds, removedEntries };
}

export function buildAgentExportPackage(project: ProjectData): AgentExportResult {
  const files: Record<string, string> = {};
  const newSnapshot: Record<string, ExportSnapshotEntry> = {};
  const usedFileNames = new Set<string>(['index.md', 'changes.md']);

  const indexLines: string[] = [
    `# ${project.name} — 规格索引 (INDEX)`,
    '',
    `- **Version**: ${project.version}`,
    `- **ExportedAt**: ${new Date().toISOString()}`,
    `- **Canvases**: ${project.canvases.length}`,
    '',
    '## 画布文件清单',
    ''
  ];

  project.canvases.forEach(canvas => {
    const fileName = makeUniqueFileName(canvas.name, usedFileNames);
    const contentNodes = canvas.nodes.filter(n => !isGroupNode(n));
    const groupNodes = canvas.nodes.filter(isGroupNode);
    indexLines.push(`- \`${fileName}\` — ${canvas.name}（${contentNodes.length} 个节点，${canvas.edges.length} 条连线）`);

    const nodeMap = new Map<string, GameNode>(canvas.nodes.map(n => [n.id, n]));
    const mermaidIdMap = new Map<string, string>();
    const usedMermaidIds = new Set<string>();

    contentNodes.forEach(n => {
      let mid = toMermaidId(n.data.shortId, n.id);
      let suffix = 2;
      while (usedMermaidIds.has(mid)) {
        mid = `${toMermaidId(n.data.shortId, n.id)}_${suffix}`;
        suffix += 1;
      }
      usedMermaidIds.add(mid);
      mermaidIdMap.set(n.id, mid);
    });

    const mermaidLines: string[] = ['```mermaid', 'flowchart LR'];
    const renderedInGroup = new Set<string>();
    groupNodes.forEach(grp => {
      const members = contentNodes.filter(n => n.parentId === grp.id);
      if (members.length === 0) return;
      const baseGid = toMermaidId(grp.data.shortId, grp.id);
      let gid = usedMermaidIds.has(baseGid) ? `grp_${baseGid}` : baseGid;
      let suffix = 2;
      while (usedMermaidIds.has(gid)) {
        gid = `grp_${baseGid}_${suffix}`;
        suffix += 1;
      }
      usedMermaidIds.add(gid);
      mermaidLines.push(`  subgraph ${gid}["${escapeMermaid(grp.data.title)}"]`);
      members.forEach(n => {
        renderedInGroup.add(n.id);
        const mid = mermaidIdMap.get(n.id) ?? n.id;
        mermaidLines.push(`    ${mid}["${escapeMermaid(`${n.data.shortId}: ${n.data.title}`)}"]`);
      });
      mermaidLines.push('  end');
    });
    contentNodes.forEach(n => {
      if (renderedInGroup.has(n.id)) return;
      const mid = mermaidIdMap.get(n.id) ?? n.id;
      mermaidLines.push(`  ${mid}["${escapeMermaid(`${n.data.shortId}: ${n.data.title}`)}"]`);
    });
    canvas.edges.forEach(e => {
      const s = nodeMap.get(e.source);
      const t = nodeMap.get(e.target);
      if (!s || !t || isGroupNode(s) || isGroupNode(t)) return;
      const sm = mermaidIdMap.get(s.id) ?? s.id;
      const tm = mermaidIdMap.get(t.id) ?? t.id;
      const arrow = e.data?.dashed ? '-.->' : '-->';
      const lbl = e.label ? `|"${escapeMermaid(String(e.label))}"|` : '';
      mermaidLines.push(`  ${sm} ${arrow}${lbl} ${tm}`);
    });
    mermaidLines.push('```');

    const canvasSections: string[] = [
      `# ${canvas.name}`,
      '',
      '## 拓扑关系图 (Mermaid)',
      '',
      ...mermaidLines,
      ''
    ];

    contentNodes.forEach(node => {
      const md = buildNodeMarkdown(node, canvas, nodeMap, project.canvases);
      canvasSections.push(md, '');
      newSnapshot[node.data.shortId] = {
        shortId: node.data.shortId,
        title: node.data.title,
        canvasName: canvas.name,
        hash: simpleHash(md)
      };
    });

    files[fileName] = canvasSections.join('\n').trim() + '\n';

    indexLines.push('', `### ${canvas.name} 拓扑`, '', ...mermaidLines, '');
  });

  const prev = project.lastExportSnapshot ?? {};
  const added: string[] = [];
  const modified: string[] = [];
  const removed: string[] = [];

  for (const [id, entry] of Object.entries(newSnapshot)) {
    if (!prev[id]) {
      added.push(`- [新增] \`${id}\` ${entry.title}（${entry.canvasName}）`);
    } else if (prev[id].hash !== entry.hash) {
      modified.push(`- [修改] \`${id}\` ${entry.title}（${entry.canvasName}）`);
    }
  }
  for (const [id, entry] of Object.entries(prev)) {
    if (!newSnapshot[id]) {
      removed.push(`- [删除] \`${id}\` ${entry.title}（原所在：${entry.canvasName}）`);
    }
  }

  const changesLines: string[] = [
    '# 增量变更单 (CHANGES)',
    '',
    `- **生成时间**: ${new Date().toISOString()}`,
    `- **变更统计**: 新增 ${added.length} | 修改 ${modified.length} | 删除 ${removed.length}`,
    '',
    '## 新增节点',
    added.length ? added.join('\n') : '_无_',
    '',
    '## 修改节点',
    modified.length ? modified.join('\n') : '_无_',
    '',
    '## 删除节点',
    removed.length ? removed.join('\n') : '_无_',
    ''
  ];

  files['INDEX.md'] = indexLines.join('\n').trim() + '\n';
  files['CHANGES.md'] = changesLines.join('\n').trim() + '\n';

  return { files, newSnapshot, changedSummary: { added, modified, removed } };
}
