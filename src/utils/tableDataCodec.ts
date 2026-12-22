import type { TableColumnType } from '../types/schema';

export interface ImportedTableData {
  title: string;
  columns: string[];
  columnTypes: TableColumnType[];
  rows: string[][];
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function inferColumnTypes(columns: string[], rows: string[][]): TableColumnType[] {
  return columns.map((_col, ci) => {
    const nonEmpty = rows.map(r => (r[ci] ?? '').trim()).filter(Boolean);
    if (nonEmpty.length === 0) return 'text';
    const allNumeric = nonEmpty.every(v => /^-?\d+(?:\.\d+)?$/.test(v));
    return allNumeric ? 'number' : 'text';
  });
}

export function parseJsonToTable(jsonText: string, fallbackTitle = 'JSON 数据表'): ImportedTableData {
  const parsed: unknown = JSON.parse(jsonText);

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { title: fallbackTitle, columns: ['字段', '值'], columnTypes: ['text', 'text'], rows: [] };
    }
    if (parsed.every(item => item !== null && typeof item === 'object' && !Array.isArray(item))) {
      const colSet = new Set<string>();
      const objs = parsed as Record<string, unknown>[];
      objs.forEach(obj => Object.keys(obj).forEach(k => colSet.add(k)));
      const columns = Array.from(colSet);
      const rows = objs.map(obj => columns.map(k => formatCellValue(obj[k])));
      return {
        title: fallbackTitle,
        columns,
        columnTypes: inferColumnTypes(columns, rows),
        rows
      };
    }
    const rows = parsed.map((item, idx) => [String(idx), formatCellValue(item)]);
    return {
      title: fallbackTitle,
      columns: ['索引', '值'],
      columnTypes: ['number', 'text'],
      rows
    };
  }

  if (parsed !== null && typeof parsed === 'object') {
    const entries = Object.entries(parsed as Record<string, unknown>);
    const rows = entries.map(([k, v]) => [k, formatCellValue(v)]);
    return {
      title: fallbackTitle,
      columns: ['键', '值'],
      columnTypes: inferColumnTypes(['键', '值'], rows),
      rows
    };
  }

  throw new Error('JSON 必须是对象数组（如 [{...}]）或键值对象（{...}）');
}

export function parseCsvToTable(csvText: string, fallbackTitle = 'CSV 数据表'): ImportedTableData {
  const text = csvText.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      cell = '';
      matrix.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(cell);
      cell = '';
      matrix.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }

  const nonEmptyRows = matrix.filter(r => r.some(c => c.trim() !== ''));
  if (nonEmptyRows.length === 0) {
    return { title: fallbackTitle, columns: ['列1'], columnTypes: ['text'], rows: [] };
  }

  const colCount = Math.max(...nonEmptyRows.map(r => r.length));
  const columns = Array.from({ length: colCount }, (_, i) => nonEmptyRows[0][i]?.trim() || `列${i + 1}`);
  const rows = nonEmptyRows.slice(1).map(r => Array.from({ length: colCount }, (_, i) => r[i] ?? ''));
  return {
    title: fallbackTitle,
    columns,
    columnTypes: inferColumnTypes(columns, rows),
    rows
  };
}

function deserializeCell(raw: string, colType?: TableColumnType): unknown {
  const trimmed = raw.trim();
  if (trimmed === '') return '';
  if (colType === 'number' && /^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
  ) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return raw;
    }
  }
  return raw;
}

export function serializeTableToJson(
  columns: string[],
  rows: string[][],
  columnTypes?: TableColumnType[]
): string {
  const records = rows.map(row => {
    const obj: Record<string, unknown> = {};
    columns.forEach((col, ci) => {
      const key = col.trim() || `col_${ci + 1}`;
      obj[key] = deserializeCell(row[ci] ?? '', columnTypes?.[ci]);
    });
    return obj;
  });
  return JSON.stringify(records, null, 2);
}
