import { NODE_TYPE_META, type ProjectData } from '../types/schema';

export interface RefOption {
  token: string;
  label: string;
  meta: string;
  color: string;
}

export interface ActiveRefQuery {
  /** Start index of '@' in the string */
  start: number;
  /** End index (usually cursor position) */
  end: number;
  /** Text typed after '@' */
  query: string;
}

export function buildRefOptions(project?: ProjectData): RefOption[] {
  if (!project) return [];
  const list: RefOption[] = [];
  project.canvases.forEach(canvas => {
    canvas.nodes.forEach(node => {
      if (node.data.portalTarget) return;
      const meta = NODE_TYPE_META[node.data.category] ?? NODE_TYPE_META.note;
      list.push({
        token: `@${node.data.shortId}`,
        label: `${node.data.shortId} · ${node.data.title}`,
        meta: canvas.name,
        color: meta.color
      });
      node.data.blocks.forEach(b => {
        if (b.kind === 'table') {
          b.rows.slice(0, 30).forEach(r => {
            const rowKey = (r[0] ?? '').trim();
            if (!rowKey) return;
            const rowName = (r[1] ?? '').trim();
            list.push({
              token: `@${node.data.shortId}:${rowKey}`,
              label: `${node.data.shortId}:${rowKey}${rowName ? ` (${rowName})` : ''}`,
              meta: `${canvas.name} / ${b.title}`,
              color: '#22d3ee'
            });
          });
        }
      });
    });
  });
  return list;
}

export function filterRefOptions(options: RefOption[], query: string, limit = 30): RefOption[] {
  const q = query.trim().toLowerCase();
  return options
    .filter(opt => !q || `${opt.token} ${opt.label} ${opt.meta}`.toLowerCase().includes(q))
    .slice(0, limit);
}

/**
 * Detects an active `@query` immediately preceding `cursorPos` while ignoring
 * email-like patterns (e.g. `foo@bar.com`).
 */
export function detectActiveRefQuery(text: string, cursorPos: number): ActiveRefQuery | null {
  if (cursorPos < 0 || cursorPos > text.length) return null;
  const before = text.slice(0, cursorPos);
  const match = /(^|[^\w.])@([A-Za-z0-9_:-]*)$/.exec(before);
  if (!match) return null;
  const query = match[2];
  const start = cursorPos - query.length - 1;
  return { start, end: cursorPos, query };
}

export function replaceRefTokenAtCursor(
  text: string,
  start: number,
  end: number,
  token: string
): { nextText: string; nextCursor: number } {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));
  const prefix = text.slice(0, safeStart);
  const suffix = text.slice(safeEnd);
  const nextText = `${prefix}${token}${suffix}`;
  return { nextText, nextCursor: prefix.length + token.length };
}

/** Proper RFC-4180 CSV serializer */
export function serializeTableToCsv(columns: string[], rows: string[][]): string {
  const esc = (cell: string): string => {
    const val = cell ?? '';
    if (/[",\r\n]/.test(val)) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };
  return [columns.map(esc).join(','), ...rows.map(r => columns.map((_, i) => esc(r[i] ?? '')).join(','))].join('\n');
}
