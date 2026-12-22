import {
  DEV_STATUS_META,
  NODE_TYPE_META,
  type ContentBlock,
  type DevStatus,
  type GameNode,
  type ImportedMarkdownFile,
  type NodeCategory
} from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';

const uid = () => Math.random().toString(36).slice(2, 9);

export interface ParsedMarkdownNode {
  shortId: string;
  title: string;
  category?: NodeCategory;
  status?: DevStatus;
  canvasName?: string;
  blocks: ContentBlock[];
  sourceFile: string;
}

export interface MarkdownImportPlan {
  parsedNodes: ParsedMarkdownNode[];
  toUpdate: ParsedMarkdownNode[];
  toAdd: ParsedMarkdownNode[];
}

export interface MarkdownImportResult {
  updated: number;
  added: number;
}

function unescapeTableCell(cell: string): string {
  return cell
    .trim()
    .replace(/\\\|/g, '|')
    .replace(/<br\s*\/?>/gi, '\n');
}

export function splitMarkdownTableRow(line: string): string[] {
  const trimmed = line.trim();
  let inner = trimmed;
  if (inner.startsWith('|')) inner = inner.slice(1);
  if (inner.endsWith('|') && !inner.endsWith('\\|')) inner = inner.slice(0, -1);

  const cells: string[] = [];
  let buf = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '\\' && inner[i + 1] === '|') {
      buf += '\\|';
      i += 1;
      continue;
    }
    if (ch === '|') {
      cells.push(unescapeTableCell(buf));
      buf = '';
      continue;
    }
    buf += ch;
  }
  cells.push(unescapeTableCell(buf));
  return cells;
}

function isTableSeparatorLine(line: string): boolean {
  return /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
}

function resolveCategory(raw: string): NodeCategory | undefined {
  const cleaned = raw.trim();
  if (cleaned in NODE_TYPE_META) return cleaned as NodeCategory;
  for (const [key, meta] of Object.entries(NODE_TYPE_META)) {
    if (cleaned === meta.label || cleaned.includes(meta.label) || cleaned.toUpperCase() === meta.prefix) {
      return key as NodeCategory;
    }
  }
  return undefined;
}

function resolveStatus(raw: string): DevStatus | undefined {
  const cleaned = raw.trim();
  if (cleaned in DEV_STATUS_META) return cleaned as DevStatus;
  for (const [key, meta] of Object.entries(DEV_STATUS_META)) {
    const plain = meta.label.replace(/[^\u4e00-\u9fffA-Za-z0-9]+/g, '').trim();
    if (cleaned === meta.label || (plain && cleaned.includes(plain))) {
      return key as DevStatus;
    }
  }
  return undefined;
}

function parseSectionBlocks(title: string | undefined, bodyLines: string[]): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  const textBuf: string[] = [];

  const flushText = () => {
    const content = textBuf.join('\n').trim();
    textBuf.length = 0;
    if (!content || content === '_（空文本）_') return;
    blocks.push({
      id: uid(),
      kind: 'markdown',
      title: title ?? '说明',
      content
    });
  };

  let i = 0;
  while (i < bodyLines.length) {
    const line = bodyLines[i];
    const next = bodyLines[i + 1];
    if (line.includes('|') && next !== undefined && isTableSeparatorLine(next)) {
      flushText();
      const columns = splitMarkdownTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < bodyLines.length && bodyLines[i].trim().startsWith('|')) {
        const parsedRow = splitMarkdownTableRow(bodyLines[i]);
        rows.push(Array.from({ length: columns.length }, (_, ci) => parsedRow[ci] ?? ''));
        i += 1;
      }
      blocks.push({
        id: uid(),
        kind: 'table',
        title: title ?? '数据表',
        columns,
        rows
      });
      continue;
    }
    textBuf.push(line);
    i += 1;
  }

  flushText();
  return blocks;
}

export function parseMarkdownToNodes(markdown: string, sourceFile = 'import.md'): ParsedMarkdownNode[] {
  const normalized = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const anchorRegex = /<!--\s*node:([^>\s]+)\s*-->/g;
  const matches: { shortId: string; start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = anchorRegex.exec(normalized)) !== null) {
    matches.push({ shortId: m[1].trim(), start: m.index, end: anchorRegex.lastIndex });
  }
  if (matches.length === 0) return [];

  const nodes: ParsedMarkdownNode[] = [];

  for (let idx = 0; idx < matches.length; idx++) {
    const cur = matches[idx];
    const nextStart = idx + 1 < matches.length ? matches[idx + 1].start : normalized.length;
    const rawSection = normalized.slice(cur.end, nextStart).trim();
    const lines = rawSection.split('\n');

    let shortId = cur.shortId;
    let title = cur.shortId;
    let category: NodeCategory | undefined;
    let status: DevStatus | undefined;
    let canvasName: string | undefined;

    let cursor = 0;
    // Skip leading blank lines
    while (cursor < lines.length && !lines[cursor].trim()) cursor += 1;

    // Heading: ## [ID] Title  OR  ## Title
    if (cursor < lines.length && /^##\s+/.test(lines[cursor])) {
      const heading = lines[cursor].replace(/^##\s+/, '').trim();
      const bracketMatch = heading.match(/^\[([^\]]+)\]\s*(.*)$/);
      if (bracketMatch) {
        shortId = bracketMatch[1].trim() || shortId;
        title = bracketMatch[2].trim() || shortId;
      } else {
        title = heading || shortId;
      }
      cursor += 1;
    }

    // Metadata bullet lines immediately under heading
    let isPortalSection = false;
    while (cursor < lines.length) {
      const trimmed = lines[cursor].trim();
      if (!trimmed) {
        cursor += 1;
        continue;
      }
      const metaMatch = trimmed.match(/^-\s+\*\*(ID|Type|Status|Canvas|Inputs|Outputs|PortalTo)\*\*:\s*(.*)$/i);
      if (!metaMatch) break;
      const key = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim().replace(/^`|`$/g, '');
      if (key === 'portalto') {
        isPortalSection = true;
      } else if (key === 'id' && val) shortId = val;
      else if (key === 'type') category = resolveCategory(val);
      else if (key === 'status') status = resolveStatus(val);
      else if (key === 'canvas' && val) canvasName = val;
      cursor += 1;
    }

    // Skip portal pointer sections to avoid overwriting or duplicating proxy nodes
    if (isPortalSection) continue;

    // Remaining lines split by ### subsections
    const blocks: ContentBlock[] = [];
    let currentSubTitle: string | undefined;
    let currentLines: string[] = [];

    const flushSubsection = () => {
      if (currentLines.length === 0) return;
      blocks.push(...parseSectionBlocks(currentSubTitle, currentLines));
      currentLines = [];
    };

    for (; cursor < lines.length; cursor++) {
      const line = lines[cursor];
      if (/^###\s+/.test(line)) {
        flushSubsection();
        currentSubTitle = line.replace(/^###\s+/, '').trim();
      } else {
        currentLines.push(line);
      }
    }
    flushSubsection();

    nodes.push({
      shortId,
      title,
      category,
      status,
      canvasName,
      blocks,
      sourceFile
    });
  }

  return nodes;
}

export function buildMarkdownImportPlan(files: ImportedMarkdownFile[]): MarkdownImportPlan {
  const parsedNodes: ParsedMarkdownNode[] = [];
  files.forEach(file => {
    parsedNodes.push(...parseMarkdownToNodes(file.content, file.fileName));
  });

  // Deduplicate by shortId (last occurrence wins)
  const dedupedMap = new Map<string, ParsedMarkdownNode>();
  parsedNodes.forEach(n => dedupedMap.set(n.shortId, n));
  const uniqueNodes = Array.from(dedupedMap.values());

  const existingIds = new Set<string>();
  useProjectStore.getState().project.canvases.forEach(c => {
    c.nodes.forEach(n => existingIds.add(n.data.shortId));
  });

  const toUpdate: ParsedMarkdownNode[] = [];
  const toAdd: ParsedMarkdownNode[] = [];
  uniqueNodes.forEach(n => {
    if (existingIds.has(n.shortId)) toUpdate.push(n);
    else toAdd.push(n);
  });

  return { parsedNodes: uniqueNodes, toUpdate, toAdd };
}

/**
 * Incrementally syncs parsed Markdown nodes back into the project as a single undoable step.
 * Existing coordinates, custom ports, and image blocks are strictly preserved.
 */
export function applyMarkdownImport(plan: MarkdownImportPlan): MarkdownImportResult {
  if (plan.toUpdate.length === 0 && plan.toAdd.length === 0) {
    return { updated: 0, added: 0 };
  }

  const store = useProjectStore.getState();
  store.pushHistory();

  const now = new Date().toISOString();
  const updateMap = new Map<string, ParsedMarkdownNode>(plan.toUpdate.map(n => [n.shortId, n]));
  let updated = 0;
  let added = 0;

  const canvases = store.project.canvases.map(canvas => {
    const nextNodes = canvas.nodes.map(node => {
      const incoming = updateMap.get(node.data.shortId);
      if (!incoming) return node;
      updated += 1;

      const preservedImages = node.data.blocks.filter(b => b.kind === 'image');
      const existingNonImages = node.data.blocks.filter(b => b.kind !== 'image');
      const reusedIds = new Set<string>();

      const mergedBlocks = incoming.blocks.map(block => {
        const match = existingNonImages.find(
          prev =>
            !reusedIds.has(prev.id) &&
            prev.kind === block.kind &&
            (prev.title ?? '') === (block.title ?? '')
        );
        if (match) {
          reusedIds.add(match.id);
          return { ...block, id: match.id };
        }
        return block;
      });

      return {
        ...node,
        // Strictly preserve position, ports, and image blocks
        data: {
          ...node.data,
          title: incoming.title || node.data.title,
          category: incoming.category ?? node.data.category,
          status: incoming.status ?? node.data.status,
          blocks: [...mergedBlocks, ...preservedImages],
          updatedAt: now
        }
      };
    });

    return { ...canvas, nodes: nextNodes };
  });

  // Append newly discovered nodes to matching canvas (by name) or active canvas
  const byCanvasId = new Map(canvases.map(c => [c.id, c]));
  const byCanvasName = new Map(canvases.map(c => [c.name, c]));

  plan.toAdd.forEach((incoming, idx) => {
    const targetCanvas =
      (incoming.canvasName && byCanvasName.get(incoming.canvasName)) ||
      byCanvasId.get(store.project.activeCanvasId) ||
      canvases[0];
    if (!targetCanvas) return;

    const existingCount = targetCanvas.nodes.length;
    const newNode: GameNode = {
      id: `n_${uid()}`,
      type: 'gameNode',
      position: {
        x: 100 + ((existingCount + idx) % 3) * 360,
        y: 120 + Math.floor((existingCount + idx) / 3) * 280
      },
      data: {
        shortId: incoming.shortId,
        title: incoming.title,
        category: incoming.category ?? 'note',
        status: incoming.status ?? 'draft',
        blocks: incoming.blocks,
        ports: [],
        updatedAt: now
      }
    };
    targetCanvas.nodes = [...targetCanvas.nodes, newNode];
    added += 1;
  });

  useProjectStore.setState(s => ({
    project: {
      ...s.project,
      canvases,
      updatedAt: now
    },
    dirty: true
  }));

  return { updated, added };
}
