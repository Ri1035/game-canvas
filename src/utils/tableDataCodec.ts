import type { EngineJsonShape, TableColumnType } from '../types/schema';
import { serializeTableToCsv } from './refOptions';

export interface ImportedTableData {
  title: string;
  columns: string[];
  columnTypes: TableColumnType[];
  rows: string[][];
  jsonShape?: EngineJsonShape;
}

export interface TableRowFieldDiff {
  column: string;
  before: string;
  after: string;
}

export interface TableSyncDiffSummary {
  identical: boolean;
  keyBased: boolean;
  addedColumns: string[];
  removedColumns: string[];
  addedRows: { key: string; preview: string }[];
  removedRows: { key: string; preview: string }[];
  modifiedRows: { key: string; changes: TableRowFieldDiff[] }[];
  totalChanges: number;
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
      return {
        title: fallbackTitle,
        columns: ['字段', '值'],
        columnTypes: ['text', 'text'],
        rows: [],
        jsonShape: 'array_of_objects'
      };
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
        rows,
        jsonShape: 'array_of_objects'
      };
    }
    const rows = parsed.map((item, idx) => [String(idx), formatCellValue(item)]);
    return {
      title: fallbackTitle,
      columns: ['索引', '值'],
      columnTypes: ['number', 'text'],
      rows,
      jsonShape: 'array_of_objects'
    };
  }

  if (parsed !== null && typeof parsed === 'object') {
    const entries = Object.entries(parsed as Record<string, unknown>);
    const rows = entries.map(([k, v]) => [k, formatCellValue(v)]);
    return {
      title: fallbackTitle,
      columns: ['键', '值'],
      columnTypes: inferColumnTypes(['键', '值'], rows),
      rows,
      jsonShape: 'key_value_object'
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

function deserializeCell(
  raw: string,
  colType?: TableColumnType,
  polymorphicValue = false
): unknown {
  const trimmed = raw.trim();
  if (trimmed === '') return '';
  if (colType === 'number' && /^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  if (polymorphicValue && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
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
  columnTypes?: TableColumnType[],
  jsonShape: EngineJsonShape = 'array_of_objects'
): string {
  if (jsonShape === 'key_value_object' && columns.length >= 2) {
    const dict: Record<string, unknown> = {};
    for (const row of rows) {
      const key = (row[0] ?? '').trim();
      if (!key) continue;
      dict[key] = deserializeCell(row[1] ?? '', columnTypes?.[1], true);
    }
    return JSON.stringify(dict, null, 2);
  }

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

export function parseEngineFileToTable(
  content: string,
  format: 'json' | 'csv',
  fallbackTitle = '引擎数据表'
): ImportedTableData {
  return format === 'csv'
    ? parseCsvToTable(content, fallbackTitle)
    : parseJsonToTable(content, fallbackTitle);
}

export function serializeTableToEngineFile(
  table: { columns: string[]; rows: string[][]; columnTypes?: TableColumnType[] },
  format: 'json' | 'csv',
  jsonShape: EngineJsonShape = 'array_of_objects'
): string {
  if (format === 'csv') {
    return `${serializeTableToCsv(table.columns, table.rows)}\n`;
  }
  return `${serializeTableToJson(table.columns, table.rows, table.columnTypes, jsonShape)}\n`;
}

function hasUniquePrimaryKeys(rows: string[][]): boolean {
  if (rows.length === 0) return true;
  const seen = new Set<string>();
  for (const r of rows) {
    const k = (r[0] ?? '').trim();
    if (!k || seen.has(k)) return false;
    seen.add(k);
  }
  return true;
}

function formatRowPreview(columns: string[], row: string[]): string {
  return columns
    .slice(0, 4)
    .map((c, i) => `${c}=${(row[i] ?? '').slice(0, 24)}`)
    .join(', ');
}

/**
 * 计算从 `before` 表变更为 `after` 表时的列级、行级与字段级差异（支持主键对齐或行号对齐）。
 */
export function computeTableSyncDiff(
  before: { columns: string[]; rows: string[][] },
  after: { columns: string[]; rows: string[][] }
): TableSyncDiffSummary {
  const beforeCols = before.columns.map(c => c.trim());
  const afterCols = after.columns.map(c => c.trim());
  const beforeColSet = new Set(beforeCols);
  const afterColSet = new Set(afterCols);

  const addedColumns = afterCols.filter(c => c && !beforeColSet.has(c));
  const removedColumns = beforeCols.filter(c => c && !afterColSet.has(c));

  const keyBased =
    beforeCols.length > 0 &&
    afterCols.length > 0 &&
    beforeCols[0] === afterCols[0] &&
    hasUniquePrimaryKeys(before.rows) &&
    hasUniquePrimaryKeys(after.rows);

  const addedRows: { key: string; preview: string }[] = [];
  const removedRows: { key: string; preview: string }[] = [];
  const modifiedRows: { key: string; changes: TableRowFieldDiff[] }[] = [];

  const beforeColIndex = new Map<string, number>();
  beforeCols.forEach((c, idx) => {
    if (!beforeColIndex.has(c)) beforeColIndex.set(c, idx);
  });

  if (keyBased) {
    const beforeMap = new Map<string, string[]>();
    before.rows.forEach(r => beforeMap.set((r[0] ?? '').trim(), r));
    const afterMap = new Map<string, string[]>();
    after.rows.forEach(r => afterMap.set((r[0] ?? '').trim(), r));

    for (const [key, aRow] of afterMap.entries()) {
      const bRow = beforeMap.get(key);
      if (!bRow) {
        addedRows.push({ key, preview: formatRowPreview(afterCols, aRow) });
        continue;
      }
      const changes: TableRowFieldDiff[] = [];
      afterCols.forEach((col, ai) => {
        const bi = beforeColIndex.get(col);
        if (bi === undefined) return;
        const bv = bRow[bi] ?? '';
        const av = aRow[ai] ?? '';
        if (bv !== av) {
          changes.push({ column: col, before: bv, after: av });
        }
      });
      if (changes.length > 0) {
        modifiedRows.push({ key, changes });
      }
    }

    for (const [key, bRow] of beforeMap.entries()) {
      if (!afterMap.has(key)) {
        removedRows.push({ key, preview: formatRowPreview(beforeCols, bRow) });
      }
    }
  } else {
    const maxLen = Math.max(before.rows.length, after.rows.length);
    for (let i = 0; i < maxLen; i++) {
      const bRow = before.rows[i];
      const aRow = after.rows[i];
      const rowLabel = `#${i + 1}`;
      if (!bRow && aRow) {
        addedRows.push({ key: rowLabel, preview: formatRowPreview(afterCols, aRow) });
      } else if (bRow && !aRow) {
        removedRows.push({ key: rowLabel, preview: formatRowPreview(beforeCols, bRow) });
      } else if (bRow && aRow) {
        const changes: TableRowFieldDiff[] = [];
        const colMax = Math.max(beforeCols.length, afterCols.length);
        for (let ci = 0; ci < colMax; ci++) {
          const bv = bRow[ci] ?? '';
          const av = aRow[ci] ?? '';
          if (bv !== av) {
            changes.push({
              column: afterCols[ci] || beforeCols[ci] || `列${ci + 1}`,
              before: bv,
              after: av
            });
          }
        }
        if (changes.length > 0) {
          modifiedRows.push({ key: rowLabel, changes });
        }
      }
    }
  }

  const totalChanges =
    addedColumns.length +
    removedColumns.length +
    addedRows.length +
    removedRows.length +
    modifiedRows.length;

  return {
    identical: totalChanges === 0,
    keyBased,
    addedColumns,
    removedColumns,
    addedRows,
    removedRows,
    modifiedRows,
    totalChanges
  };
}
