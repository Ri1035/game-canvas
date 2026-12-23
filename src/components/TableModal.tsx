import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  AtSign,
  ClipboardCopy,
  ClipboardPaste,
  CopyPlus,
  Download,
  Lock,
  Maximize2,
  Plus,
  Redo2,
  Search,
  Trash2,
  Undo2,
  Upload,
  X
} from 'lucide-react';
import type { ProjectData, TableBlock, TableColumnType, TableFileBinding } from '../types/schema';
import { renderMarkdownTable } from '../utils/markdownExporter';
import {
  buildRefOptions,
  detectActiveRefQuery,
  filterRefOptions,
  replaceRefTokenAtCursor,
  serializeTableToCsv
} from '../utils/refOptions';
import { parseCsvToTable, parseJsonToTable, serializeTableToJson } from '../utils/tableDataCodec';
import { RefPickerPopover } from './RefPickerPopover';
import { TableEngineSyncBar } from './TableEngineSyncBar';

interface TableModalProps {
  block: TableBlock;
  nodeTitle: string;
  locked?: boolean;
  project?: ProjectData;
  projectDir?: string | null;
  onSave: (patch: Partial<TableBlock>) => void;
  onClose: () => void;
}

interface TableSnapshot {
  columns: string[];
  columnTypes: TableColumnType[];
  rows: string[][];
}

export function parseTsvText(raw: string): string[][] {
  const normalizedText = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n+$/, '');
  if (!normalizedText) return [];
  return normalizedText.split('\n').map(line => line.split('\t'));
}

const COL_TYPE_LABELS: { value: TableColumnType; label: string }[] = [
  { value: 'text', label: '文本' },
  { value: 'number', label: '数字' },
  { value: 'tag', label: '标签' }
];

const MAX_UNDO = 40;

function cloneSnap(s: TableSnapshot): TableSnapshot {
  return {
    columns: [...s.columns],
    columnTypes: [...s.columnTypes],
    rows: s.rows.map(r => [...r])
  };
}

export const TableModal: React.FC<TableModalProps> = ({
  block,
  nodeTitle,
  locked = false,
  project,
  projectDir = null,
  onSave,
  onClose
}) => {
  const [title, setTitle] = useState(block.title);
  const [columns, setColumns] = useState<string[]>([...block.columns]);
  const [columnTypes, setColumnTypes] = useState<TableColumnType[]>(() =>
    block.columns.map((_, i) => block.columnTypes?.[i] ?? 'text')
  );
  const [rows, setRows] = useState<string[][]>(() => block.rows.map(r => [...r]));
  const [fileBinding, setFileBinding] = useState<TableFileBinding | undefined>(block.fileBinding);
  const [past, setPast] = useState<TableSnapshot[]>([]);
  const [future, setFuture] = useState<TableSnapshot[]>([]);
  const [filterText, setFilterText] = useState('');
  const [sortCol, setSortCol] = useState<{ idx: number; asc: boolean } | null>(null);
  const [pasteMode, setPasteMode] = useState<'cursor' | 'append'>('cursor');
  const [pasteNotice, setPasteNotice] = useState('');
  const [dirty, setDirty] = useState(false);
  const [activeCell, setActiveCell] = useState<{ rowIdx: number; colIdx: number }>({ rowIdx: 0, colIdx: 0 });
  const [cellEditedSinceFocus, setCellEditedSinceFocus] = useState(false);
  const [multiLineCell, setMultiLineCell] = useState<{ rowIdx: number; colIdx: number; draft: string } | null>(null);
  const [refPicker, setRefPicker] = useState<{
    rowIdx: number;
    colIdx: number;
    start: number;
    end: number;
    query: string;
    activeIndex: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cellRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = (msg: string, ms = 2600) => {
    setPasteNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setPasteNotice('');
      noticeTimerRef.current = null;
    }, ms);
  };

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const pushUndo = () => {
    setPast(prev => [...prev.slice(-(MAX_UNDO - 1)), cloneSnap({ columns, columnTypes, rows })]);
    setFuture([]);
    setDirty(true);
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setFuture(f => [cloneSnap({ columns, columnTypes, rows }), ...f.slice(0, MAX_UNDO - 1)]);
    setPast(p => p.slice(0, -1));
    setColumns(prev.columns);
    setColumnTypes(prev.columnTypes);
    setRows(prev.rows);
    setDirty(true);
    showNotice('已撤销一步表格修改', 1600);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setPast(p => [...p.slice(-(MAX_UNDO - 1)), cloneSnap({ columns, columnTypes, rows })]);
    setFuture(f => f.slice(1));
    setColumns(next.columns);
    setColumnTypes(next.columnTypes);
    setRows(next.rows);
    setDirty(true);
    showNotice('已重做一步表格修改', 1600);
  };

  const focusCell = (rowIdx: number, colIdx: number) => {
    setActiveCell({ rowIdx, colIdx });
    setCellEditedSinceFocus(false);
    window.requestAnimationFrame(() => {
      const el = cellRefs.current.get(`${rowIdx}:${colIdx}`);
      el?.focus();
    });
  };

  const requestClose = () => {
    if (dirty && !window.confirm('存在未保存的表格修改，确定放弃并关闭吗？')) {
      return;
    }
    onClose();
  };

  const commitAndClose = () => {
    onSave({ title, columns, columnTypes, rows, fileBinding });
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (multiLineCell) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          pushUndo();
          setRows(prev => {
            const next = prev.map(r => [...r]);
            if (next[multiLineCell.rowIdx]) next[multiLineCell.rowIdx][multiLineCell.colIdx] = multiLineCell.draft;
            return next;
          });
          const target = { rowIdx: multiLineCell.rowIdx, colIdx: multiLineCell.colIdx };
          setMultiLineCell(null);
          focusCell(target.rowIdx, target.colIdx);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setMultiLineCell(null);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        commitAndClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Escape') {
        if (refPicker) {
          e.preventDefault();
          setRefPicker(null);
        } else {
          e.preventDefault();
          requestClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleImportDataFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const baseTitle = file.name.replace(/\.(json|csv)$/i, '') || title;
      const imported = file.name.toLowerCase().endsWith('.csv')
        ? parseCsvToTable(text, baseTitle)
        : parseJsonToTable(text, baseTitle);
      pushUndo();
      setTitle(imported.title);
      setColumns(imported.columns);
      setColumnTypes(imported.columnTypes);
      setRows(imported.rows);
      showNotice(`已导入 ${file.name}（${imported.rows.length} 行 × ${imported.columns.length} 列）`, 3200);
    } catch (err) {
      showNotice(`导入失败：${err instanceof Error ? err.message : String(err)}`, 4000);
    }
  };

  const downloadBlob = (content: string, mime: string, ext: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = (title.trim() || 'table').replace(/[\\/:*?"<>|]/g, '_');
    link.href = url;
    link.download = `${safeName}.${ext}`;
    link.click();
    URL.revokeObjectURL(url);
    showNotice(`已导出 ${safeName}.${ext}`, 2400);
  };

  const handleExportJson = () => {
    downloadBlob(
      serializeTableToJson(columns, rows, columnTypes, fileBinding?.jsonShape ?? 'array_of_objects'),
      'application/json;charset=utf-8',
      'json'
    );
  };

  const handleExportCsv = () => {
    downloadBlob(`\uFEFF${serializeTableToCsv(columns, rows)}`, 'text/csv;charset=utf-8', 'csv');
  };

  const handleCopyMarkdown = async () => {
    const md = renderMarkdownTable(columns, rows);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(md);
      } else {
        throw new Error('clipboard unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showNotice('已复制为 Markdown 表格', 2200);
  };

  const refOptions = useMemo(() => buildRefOptions(project), [project]);
  const filteredRefOptions = useMemo(
    () => (refPicker ? filterRefOptions(refOptions, refPicker.query) : []),
    [refOptions, refPicker]
  );

  const visibleRowIndices = useMemo(() => {
    let indices = rows.map((_, i) => i);
    if (filterText.trim()) {
      const q = filterText.trim().toLowerCase();
      indices = indices.filter(i => rows[i].some(cell => (cell ?? '').toLowerCase().includes(q)));
    }
    if (sortCol !== null) {
      const { idx, asc } = sortCol;
      const isNumCol = columnTypes[idx] === 'number';
      indices.sort((a, b) => {
        const va = rows[a][idx] ?? '';
        const vb = rows[b][idx] ?? '';
        const na = parseFloat(va);
        const nb = parseFloat(vb);
        if ((isNumCol || (!Number.isNaN(na) && !Number.isNaN(nb))) && !Number.isNaN(na) && !Number.isNaN(nb)) {
          return asc ? na - nb : nb - na;
        }
        return asc ? va.localeCompare(vb, 'zh-CN') : vb.localeCompare(va, 'zh-CN');
      });
    }
    return indices;
  }, [rows, filterText, sortCol, columnTypes]);

  const primaryKeyCounts = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach(r => {
      const key = (r[0] ?? '').trim();
      if (!key) return;
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return map;
  }, [rows]);

  const columnStats = useMemo(() => {
    return columns.map((_, ci) => {
      if ((columnTypes[ci] ?? 'text') !== 'number') return null;
      const nums: number[] = [];
      let invalid = 0;
      rows.forEach(r => {
        const raw = (r[ci] ?? '').trim();
        if (!raw) return;
        const n = Number(raw);
        if (Number.isFinite(n)) nums.push(n);
        else invalid++;
      });
      if (!nums.length && !invalid) return null;
      const sum = nums.reduce((acc, v) => acc + v, 0);
      return {
        count: nums.length,
        invalid,
        sum: Number.isInteger(sum) ? sum : Number(sum.toFixed(2)),
        min: nums.length ? Math.min(...nums) : null,
        max: nums.length ? Math.max(...nums) : null
      };
    });
  }, [columns, columnTypes, rows]);

  const handlePasteTSV = (e: React.ClipboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && target.dataset.ignoreTsvPaste === 'true') return;
    if (multiLineCell) return;
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    if (!text.includes('\t') && !text.includes('\n')) return;
    e.preventDefault();

    const parsedRows = parseTsvText(text);
    if (parsedRows.length === 0) return;

    pushUndo();
    const startRow = pasteMode === 'cursor' && rows.length > 0 ? Math.min(activeCell.rowIdx, rows.length) : rows.length;
    const startCol = pasteMode === 'cursor' ? Math.max(0, activeCell.colIdx) : 0;
    const maxCols = Math.max(columns.length, ...parsedRows.map(r => startCol + r.length));

    const nextCols = [...columns];
    const nextTypes = [...columnTypes];
    while (nextCols.length < maxCols) {
      nextCols.push(`列${nextCols.length + 1}`);
      nextTypes.push('text');
    }

    const nextRows = rows.map(r => {
      const copy = [...r];
      while (copy.length < maxCols) copy.push('');
      return copy;
    });

    if (pasteMode === 'append' || rows.length === 0) {
      const appended = parsedRows.map(r => {
        const copy = new Array<string>(maxCols).fill('');
        r.forEach((cell, c) => {
          copy[startCol + c] = cell;
        });
        return copy;
      });
      setColumns(nextCols);
      setColumnTypes(nextTypes);
      setRows([...nextRows, ...appended]);
      showNotice(`已在末尾粘贴追加 ${appended.length} 行数据`);
      return;
    }

    parsedRows.forEach((r, ri) => {
      const targetRow = startRow + ri;
      while (nextRows.length <= targetRow) {
        nextRows.push(new Array<string>(maxCols).fill(''));
      }
      r.forEach((cell, ci) => {
        nextRows[targetRow][startCol + ci] = cell;
      });
    });

    setColumns(nextCols);
    setColumnTypes(nextTypes);
    setRows(nextRows);
    showNotice(`已从第 ${startRow + 1} 行第 ${startCol + 1} 列粘贴 ${parsedRows.length} 行数据`);
  };

  const applyRefToken = (token: string) => {
    if (!refPicker) return;
    const { rowIdx, colIdx, start, end } = refPicker;
    pushUndo();
    let nextCursorPos = 0;
    setRows(prev => {
      const next = prev.map(r => [...r]);
      const cur = next[rowIdx]?.[colIdx] ?? '';
      const { nextText, nextCursor } = replaceRefTokenAtCursor(cur, start, end, token);
      if (next[rowIdx]) next[rowIdx][colIdx] = nextText;
      nextCursorPos = nextCursor;
      return next;
    });
    setRefPicker(null);
    window.requestAnimationFrame(() => {
      const el = cellRefs.current.get(`${rowIdx}:${colIdx}`);
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursorPos, nextCursorPos);
      }
    });
  };

  const moveColumn = (ci: number, dir: -1 | 1) => {
    const target = ci + dir;
    if (target < 0 || target >= columns.length) return;
    pushUndo();
    const swap = <T,>(arr: T[]) => {
      const copy = [...arr];
      [copy[ci], copy[target]] = [copy[target], copy[ci]];
      return copy;
    };
    setColumns(swap(columns));
    setColumnTypes(swap(columnTypes));
    setRows(rows.map(swap));
    setSortCol(null);
  };

  const handleInsertRowAt = (rowIdx: number, copyFromCurrent = false) => {
    pushUndo();
    const newRow = copyFromCurrent ? [...rows[rowIdx]] : columns.map(() => '');
    const next = [...rows];
    const insertAt = copyFromCurrent ? rowIdx + 1 : rowIdx;
    next.splice(insertAt, 0, newRow);
    setRows(next);
    focusCell(insertAt, 0);
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    displayIdx: number,
    colIdx: number
  ) => {
    if (refPicker && refPicker.rowIdx === rowIdx && refPicker.colIdx === colIdx && filteredRefOptions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setRefPicker(prev =>
          prev ? { ...prev, activeIndex: (prev.activeIndex + 1) % filteredRefOptions.length } : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setRefPicker(prev =>
          prev
            ? {
                ...prev,
                activeIndex: (prev.activeIndex - 1 + filteredRefOptions.length) % filteredRefOptions.length
              }
            : null
        );
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const opt = filteredRefOptions[Math.min(refPicker.activeIndex, filteredRefOptions.length - 1)];
        applyRefToken(opt.token);
        return;
      }
    }

    if (e.altKey && e.key === 'Enter') {
      e.preventDefault();
      setMultiLineCell({ rowIdx, colIdx, draft: rows[rowIdx]?.[colIdx] ?? '' });
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const targetDisplay = e.shiftKey ? displayIdx - 1 : displayIdx + 1;
      if (targetDisplay >= 0 && targetDisplay < visibleRowIndices.length) {
        focusCell(visibleRowIndices[targetDisplay], colIdx);
      } else if (!e.shiftKey && !filterText.trim() && sortCol === null) {
        pushUndo();
        const nextRowIdx = rows.length;
        setRows(prev => [...prev, columns.map(() => '')]);
        focusCell(nextRowIdx, colIdx);
      }
      return;
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const targetDisplay = e.key === 'ArrowDown' ? displayIdx + 1 : displayIdx - 1;
      if (targetDisplay >= 0 && targetDisplay < visibleRowIndices.length) {
        focusCell(visibleRowIndices[targetDisplay], colIdx);
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const step = e.shiftKey ? -1 : 1;
      let nextCol = colIdx + step;
      let nextDisplay = displayIdx;
      if (nextCol >= columns.length) {
        nextCol = 0;
        nextDisplay++;
      } else if (nextCol < 0) {
        nextCol = columns.length - 1;
        nextDisplay--;
      }
      if (nextDisplay >= 0 && nextDisplay < visibleRowIndices.length) {
        focusCell(visibleRowIndices[nextDisplay], nextCol);
      }
    }
  };

  const hasNumberStats = columnStats.some(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onPaste={handlePasteTSV}
    >
      <div className="w-full max-w-6xl max-h-[90vh] rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden relative">
        {/* Header */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="text-xs text-slate-400 shrink-0">{nodeTitle} /</span>
            <input
              type="text"
              data-ignore-tsv-paste="true"
              value={title}
              onChange={e => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              className="text-base font-bold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none text-slate-900 dark:text-white flex-1 min-w-0"
            />
            {dirty && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 shrink-0">
                未保存
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={past.length === 0}
              onClick={handleUndo}
              title="撤销 (Ctrl+Z)"
              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={handleRedo}
              title="重做 (Ctrl+Y)"
              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={commitAndClose}
              className="ml-1 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              保存并关闭 (Ctrl+S)
            </button>
            <button
              type="button"
              onClick={requestClose}
              className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400"
              title="关闭 (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {locked && (
          <div className="px-5 py-1.5 bg-rose-500/10 border-b border-rose-500/30 text-[11px] text-rose-500 dark:text-rose-300 flex items-center gap-1.5 shrink-0">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            此节点已标记为红线规格：外部 Agent 补丁默认禁止改动；手动保存后仍可在主画布按 Ctrl+Z 撤销。
          </div>
        )}

        {/* Game Engine JSON / CSV Two-Way Binding & Diff Sync Bar */}
        <TableEngineSyncBar
          projectDir={projectDir}
          tableTitle={title}
          columns={columns}
          columnTypes={columnTypes}
          rows={rows}
          binding={fileBinding}
          onChangeBinding={next => {
            setFileBinding(next);
            setDirty(true);
          }}
          onApplyPulledTable={(imported, nextBinding) => {
            pushUndo();
            setColumns(imported.columns);
            setColumnTypes(imported.columnTypes);
            setRows(imported.rows);
            setFileBinding(nextBinding);
            setDirty(true);
          }}
          onNotify={showNotice}
        />

        {/* Toolbar */}
        <div className="px-5 py-2 bg-slate-50 dark:bg-[#0d1117] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                pushUndo();
                const idx = rows.length;
                setRows(prev => [...prev, columns.map(() => '')]);
                focusCell(idx, 0);
              }}
              className="px-2.5 py-1 rounded-md bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> 新增行
            </button>
            <button
              type="button"
              onClick={() => {
                pushUndo();
                setColumns(prev => [...prev, `列${prev.length + 1}`]);
                setColumnTypes(prev => [...prev, 'text']);
                setRows(prev => prev.map(r => [...r, '']));
              }}
              className="px-2.5 py-1 rounded-md bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> 新增列
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.csv,application/json,text/csv"
              className="hidden"
              onChange={handleImportDataFile}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2 py-1 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-xs flex items-center gap-1"
              title="导入 JSON 对象数组或 CSV"
            >
              <Upload className="w-3.5 h-3.5" /> 导入
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="px-2 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-xs flex items-center gap-1"
              title="导出为 JSON 数组"
            >
              <Download className="w-3.5 h-3.5" /> JSON
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-2 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-xs flex items-center gap-1"
              title="导出为 CSV（含 UTF-8 BOM 兼容 Excel）"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-xs flex items-center gap-1"
              title="复制为 Markdown 表格"
            >
              <ClipboardCopy className="w-3.5 h-3.5" /> 复制 MD
            </button>
            <button
              type="button"
              onClick={() => setPasteMode(m => (m === 'cursor' ? 'append' : 'cursor'))}
              className="px-2 py-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 text-indigo-500 dark:text-indigo-300 text-[11px] flex items-center gap-1"
              title="切换 Excel/WPS/飞书 TSV 粘贴落点策略"
            >
              <ClipboardPaste className="w-3 h-3" />
              粘贴：{pasteMode === 'cursor' ? '从当前格覆盖' : '追加到末尾'}
            </button>
            {pasteNotice && <span className="text-xs text-emerald-500 font-medium">{pasteNotice}</span>}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400 font-mono">
              {filterText.trim() ? `显示 ${visibleRowIndices.length} / ${rows.length} 行` : `共 ${rows.length} 行`}
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1.5" />
              <input
                type="text"
                data-ignore-tsv-paste="true"
                value={filterText}
                onChange={e => setFilterText(e.target.value)}
                placeholder="筛选表格内容..."
                className="pl-8 pr-7 py-1 rounded-md text-xs bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
              />
              {filterText && (
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  className="absolute right-1.5 top-1.5 text-slate-400 hover:text-slate-200"
                  title="清空筛选"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-auto p-4 pt-2">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-100 dark:bg-[#1c222d] shadow-sm">
                <th className="sticky left-0 z-20 bg-slate-100 dark:bg-[#1c222d] w-12 px-2 py-2 border border-slate-300 dark:border-slate-700 text-slate-400">
                  #
                </th>
                {columns.map((col, ci) => {
                  const colType = columnTypes[ci] ?? 'text';
                  const isSorted = sortCol?.idx === ci;
                  return (
                    <th key={ci} className="border border-slate-300 dark:border-slate-700 p-1.5 min-w-[160px] align-top">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          data-ignore-tsv-paste="true"
                          value={col}
                          onChange={e => {
                            const next = [...columns];
                            next[ci] = e.target.value;
                            setColumns(next);
                            setDirty(true);
                          }}
                          className="w-full bg-transparent font-semibold text-slate-800 dark:text-slate-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          title={isSorted ? (sortCol.asc ? '当前升序（点击降序）' : '当前降序（点击取消）') : '按此列排序'}
                          onClick={() =>
                            setSortCol(prev =>
                              prev && prev.idx === ci
                                ? prev.asc
                                  ? { idx: ci, asc: false }
                                  : null
                                : { idx: ci, asc: true }
                            )
                          }
                          className={isSorted ? 'text-indigo-500' : 'text-slate-400 hover:text-indigo-400'}
                        >
                          {isSorted ? (
                            sortCol.asc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                          ) : (
                            <ArrowUpDown className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-1">
                        <select
                          value={colType}
                          onChange={e => {
                            pushUndo();
                            const next = [...columnTypes];
                            next[ci] = e.target.value as TableColumnType;
                            setColumnTypes(next);
                          }}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-300 font-normal"
                          title="列数据类型"
                        >
                          {COL_TYPE_LABELS.map(t => (
                            <option key={t.value} value={t.value} className="bg-white dark:bg-[#161b22]">{t.label}</option>
                          ))}
                        </select>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={ci === 0}
                            onClick={() => moveColumn(ci, -1)}
                            title="左移列"
                            className="p-0.5 text-slate-400 hover:text-indigo-400 disabled:opacity-25"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={ci === columns.length - 1}
                            onClick={() => moveColumn(ci, 1)}
                            title="右移列"
                            className="p-0.5 text-slate-400 hover:text-indigo-400 disabled:opacity-25"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          {columns.length > 1 && (
                            <button
                              type="button"
                              title="删除列"
                              onClick={() => {
                                pushUndo();
                                setColumns(prev => prev.filter((_, i) => i !== ci));
                                setColumnTypes(prev => prev.filter((_, i) => i !== ci));
                                setRows(prev => prev.map(r => r.filter((_, i) => i !== ci)));
                              }}
                              className="p-0.5 text-slate-400 hover:text-red-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </th>
                  );
                })}
                <th className="w-20 border border-slate-300 dark:border-slate-700 text-[10px] text-slate-400 font-normal">
                  操作
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleRowIndices.length === 0 && (
                <tr>
                  <td
                    colSpan={columns.length + 2}
                    className="py-10 text-center text-slate-400 border border-slate-300 dark:border-slate-700"
                  >
                    {rows.length === 0
                      ? '暂无数据行 · 点击「新增行」或直接粘贴 Excel / WPS / 飞书表格'
                      : '当前筛选无匹配行'}
                  </td>
                </tr>
              )}
              {visibleRowIndices.map((rowIdx, displayIdx) => (
                <tr key={rowIdx} className="hover:bg-slate-50 dark:hover:bg-[#1c222d]/40 group/row">
                  <td className="sticky left-0 z-[5] bg-white dark:bg-[#161b22] px-2 py-1.5 border border-slate-300 dark:border-slate-700 text-center text-slate-400 font-mono">
                    {displayIdx + 1}
                  </td>
                  {columns.map((_, ci) => {
                    const colType = columnTypes[ci] ?? 'text';
                    const cellVal = rows[rowIdx][ci] ?? '';
                    const isRef = /@[A-Za-z0-9_-]+/.test(cellVal);
                    const isInvalidNum =
                      colType === 'number' && cellVal.trim() !== '' && !Number.isFinite(Number(cellVal.trim()));
                    const pkTrim = ci === 0 ? cellVal.trim() : '';
                    const isDupPk = ci === 0 && pkTrim !== '' && (primaryKeyCounts.get(pkTrim) ?? 0) > 1;
                    const isEmptyPk = ci === 0 && pkTrim === '' && rows.some((_, r) => r === rowIdx && rows[r].some(v => v.trim()));
                    const isActive = activeCell.rowIdx === rowIdx && activeCell.colIdx === ci;
                    return (
                      <td
                        key={ci}
                        className={`border border-slate-300 dark:border-slate-700 p-0 ${
                          isInvalidNum
                            ? 'bg-rose-500/10'
                            : isDupPk
                              ? 'bg-amber-500/10'
                              : isEmptyPk
                                ? 'bg-amber-500/5'
                                : ''
                        }`}
                        title={
                          isInvalidNum
                            ? '数字列检测到非数值内容'
                            : isDupPk
                              ? '第 1 列主键重复，可能影响 @SHORT-ID:rowKey 引用'
                              : isEmptyPk
                                ? '第 1 列建议填写唯一主键'
                                : undefined
                        }
                      >
                        <div className="flex items-center group">
                          <input
                            ref={el => {
                              const k = `${rowIdx}:${ci}`;
                              if (el) cellRefs.current.set(k, el);
                              else cellRefs.current.delete(k);
                            }}
                            type="text"
                            inputMode={colType === 'number' ? 'decimal' : 'text'}
                            value={cellVal}
                            onFocus={() => {
                              setActiveCell({ rowIdx, colIdx: ci });
                              setCellEditedSinceFocus(false);
                            }}
                            onChange={e => {
                              if (!cellEditedSinceFocus) {
                                pushUndo();
                                setCellEditedSinceFocus(true);
                              }
                              const val = e.target.value;
                              const pos = e.target.selectionStart ?? val.length;
                              const next = rows.map((r, i) => (i === rowIdx ? [...r] : r));
                              next[rowIdx][ci] = val;
                              setRows(next);
                              setDirty(true);
                              if (project) {
                                const detected = detectActiveRefQuery(val, pos);
                                setRefPicker(
                                  detected
                                    ? { rowIdx, colIdx: ci, ...detected, activeIndex: 0 }
                                    : null
                                );
                              }
                            }}
                            onKeyDown={e => handleCellKeyDown(e, rowIdx, displayIdx, ci)}
                            className={`w-full px-2.5 py-1.5 bg-transparent focus:outline-none ${
                              isActive ? 'bg-indigo-500/10' : ''
                            } ${
                              isInvalidNum
                                ? 'font-mono text-right text-rose-500'
                                : colType === 'number'
                                  ? 'font-mono text-right text-cyan-600 dark:text-cyan-300'
                                  : colType === 'tag'
                                    ? 'text-amber-600 dark:text-amber-300 font-medium'
                                    : isRef
                                      ? 'text-indigo-500 dark:text-indigo-300 font-mono'
                                      : 'text-slate-800 dark:text-slate-200'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setMultiLineCell({ rowIdx, colIdx: ci, draft: cellVal })}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-indigo-400 shrink-0"
                            title="多行编辑长文本 (Alt+Enter)"
                          >
                            <Maximize2 className="w-2.5 h-2.5" />
                          </button>
                          {project && (
                            <button
                              type="button"
                              onClick={() => {
                                const cur = cellVal;
                                pushUndo();
                                const nextVal = `${cur}@`;
                                const next = rows.map((r, i) => (i === rowIdx ? [...r] : r));
                                next[rowIdx][ci] = nextVal;
                                setRows(next);
                                setDirty(true);
                                setRefPicker({
                                  rowIdx,
                                  colIdx: ci,
                                  start: cur.length,
                                  end: nextVal.length,
                                  query: '',
                                  activeIndex: 0
                                });
                                focusCell(rowIdx, ci);
                              }}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-cyan-400 shrink-0"
                              title="插入 @节点或表行引用"
                            >
                              <AtSign className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                  <td className="border border-slate-300 dark:border-slate-700 text-center px-1 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleInsertRowAt(rowIdx, false)}
                      className="text-slate-400 hover:text-indigo-400 p-1"
                      title="在上方插入空行"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertRowAt(rowIdx, true)}
                      className="text-slate-400 hover:text-cyan-400 p-1"
                      title="复制此行"
                    >
                      <CopyPlus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushUndo();
                        setRows(prev => prev.filter((_, i) => i !== rowIdx));
                      }}
                      className="text-slate-400 hover:text-red-400 p-1"
                      title="删除行"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            {hasNumberStats && (
              <tfoot className="sticky bottom-0 bg-slate-100 dark:bg-[#1c222d]">
                <tr className="text-[10px] font-mono text-slate-500 dark:text-slate-300">
                  <td className="px-2 py-1 border border-slate-300 dark:border-slate-700 text-center">统计</td>
                  {columnStats.map((st, ci) => (
                    <td key={ci} className="px-2 py-1 border border-slate-300 dark:border-slate-700 text-right">
                      {st
                        ? `计${st.count} · 和${st.sum}${st.min !== null ? ` · [${st.min}~${st.max}]` : ''}${st.invalid ? ` · 异常${st.invalid}` : ''}`
                        : ''}
                    </td>
                  ))}
                  <td className="border border-slate-300 dark:border-slate-700" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Footer keyboard hints */}
        <div className="px-5 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1117] text-[10px] text-slate-400 flex items-center justify-between gap-2 shrink-0">
          <span>Enter 下移（末行自动增行） · Tab 左右移 · ↑/↓ 换行 · Alt+Enter 多行长文本 · 输入 @ 引用节点/表行</span>
          <span>Ctrl+Z / Ctrl+Y 弹窗撤销重做 · Ctrl+S 保存</span>
        </div>
      </div>

      {/* Multi-line cell editor */}
      {multiLineCell && (
        <div
          className="fixed inset-0 z-[65] bg-black/50 flex items-center justify-center p-4"
          onClick={() => setMultiLineCell(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl p-4 space-y-3"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>多行编辑 · 第 {multiLineCell.rowIdx + 1} 行 / {columns[multiLineCell.colIdx]}</span>
              <button type="button" onClick={() => setMultiLineCell(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              autoFocus
              rows={6}
              data-ignore-tsv-paste="true"
              value={multiLineCell.draft}
              onChange={e => setMultiLineCell({ ...multiLineCell, draft: e.target.value })}
              className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
            />
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>Ctrl+Enter 确认写入 · Esc 取消</span>
              <button
                type="button"
                onClick={() => {
                  pushUndo();
                  setRows(prev => {
                    const next = prev.map(r => [...r]);
                    if (next[multiLineCell.rowIdx]) next[multiLineCell.rowIdx][multiLineCell.colIdx] = multiLineCell.draft;
                    return next;
                  });
                  const target = { rowIdx: multiLineCell.rowIdx, colIdx: multiLineCell.colIdx };
                  setMultiLineCell(null);
                  focusCell(target.rowIdx, target.colIdx);
                }}
                className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
              >
                写入单元格
              </button>
            </div>
          </div>
        </div>
      )}

      {/* @Reference Picker Popover */}
      {refPicker && project && (
        <RefPickerPopover
          options={filteredRefOptions}
          query={refPicker.query}
          activeIndex={Math.min(refPicker.activeIndex, Math.max(0, filteredRefOptions.length - 1))}
          positionStyle={{ bottom: 96, right: 44 }}
          onChangeActiveIndex={idx => setRefPicker(prev => (prev ? { ...prev, activeIndex: idx } : null))}
          onSelect={applyRefToken}
          onClose={() => setRefPicker(null)}
        />
      )}
    </div>
  );
};
