import React, { useMemo, useRef, useState } from 'react';
import { ArrowUpDown, AtSign, ClipboardPaste, Download, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { NODE_TYPE_META, type ProjectData, type TableBlock, type TableColumnType } from '../types/schema';
import { parseCsvToTable, parseJsonToTable, serializeTableToJson } from '../utils/tableDataCodec';

interface TableModalProps {
  block: TableBlock;
  nodeTitle: string;
  project?: ProjectData;
  onSave: (patch: Partial<TableBlock>) => void;
  onClose: () => void;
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

interface RefOption {
  token: string;
  label: string;
  meta: string;
  color: string;
}

export const TableModal: React.FC<TableModalProps> = ({ block, nodeTitle, project, onSave, onClose }) => {
  const [title, setTitle] = useState(block.title);
  const [columns, setColumns] = useState<string[]>([...block.columns]);
  const [columnTypes, setColumnTypes] = useState<TableColumnType[]>(() =>
    block.columns.map((_, i) => block.columnTypes?.[i] ?? 'text')
  );
  const [rows, setRows] = useState<string[][]>(block.rows.map(r => [...r]));
  const [filterText, setFilterText] = useState('');
  const [sortCol, setSortCol] = useState<{ idx: number; asc: boolean } | null>(null);
  const [pasteNotice, setPasteNotice] = useState('');
  const [refPicker, setRefPicker] = useState<{ rowIdx: number; colIdx: number; query: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      setTitle(imported.title);
      setColumns(imported.columns);
      setColumnTypes(imported.columnTypes);
      setRows(imported.rows);
      setPasteNotice(`已导入 ${file.name}（${imported.rows.length} 行 × ${imported.columns.length} 列）`);
      window.setTimeout(() => setPasteNotice(''), 3200);
    } catch (err) {
      setPasteNotice(`导入失败：${err instanceof Error ? err.message : String(err)}`);
      window.setTimeout(() => setPasteNotice(''), 4000);
    }
  };

  const handleExportJson = () => {
    const json = serializeTableToJson(columns, rows, columnTypes);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = (title.trim() || 'table').replace(/[\\/:*?"<>|]/g, '_');
    link.href = url;
    link.download = `${safeName}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setPasteNotice(`已导出 ${safeName}.json`);
    window.setTimeout(() => setPasteNotice(''), 2400);
  };

  const refOptions = useMemo<RefOption[]>(() => {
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
            b.rows.slice(0, 20).forEach(r => {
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
  }, [project]);

  const filteredRefOptions = useMemo(() => {
    if (!refPicker) return [];
    const q = refPicker.query.trim().toLowerCase();
    return refOptions
      .filter(opt => !q || `${opt.token} ${opt.label} ${opt.meta}`.toLowerCase().includes(q))
      .slice(0, 40);
  }, [refOptions, refPicker]);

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

  const handlePasteTSV = (e: React.ClipboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && target.dataset.ignoreTsvPaste === 'true') return;
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    if (!text.includes('\t') && !text.includes('\n')) return;
    e.preventDefault();

    const parsedRows = parseTsvText(text);
    if (parsedRows.length === 0) return;

    const maxCols = Math.max(columns.length, ...parsedRows.map(r => r.length));
    const nextCols = [...columns];
    const nextTypes = [...columnTypes];
    while (nextCols.length < maxCols) {
      nextCols.push(`列${nextCols.length + 1}`);
      nextTypes.push('text');
    }

    const normalized = parsedRows.map(r => {
      const copy = [...r];
      while (copy.length < maxCols) copy.push('');
      return copy;
    });

    setColumns(nextCols);
    setColumnTypes(nextTypes);
    setRows(prev => [...prev, ...normalized]);
    setPasteNotice(`已从剪贴板粘贴追加 ${normalized.length} 行数据`);
    setTimeout(() => setPasteNotice(''), 2500);
  };

  const applyRefToken = (token: string) => {
    if (!refPicker) return;
    const { rowIdx, colIdx } = refPicker;
    setRows(prev => {
      const next = prev.map(r => [...r]);
      const cur = next[rowIdx][colIdx] ?? '';
      if (cur.endsWith('@')) {
        next[rowIdx][colIdx] = `${cur.slice(0, -1)}${token}`;
      } else {
        next[rowIdx][colIdx] = cur ? `${cur} ${token}` : token;
      }
      return next;
    });
    setRefPicker(null);
  };

  const commitAndClose = () => {
    onSave({ title, columns, columnTypes, rows });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onPaste={handlePasteTSV}
    >
      <div className="w-full max-w-5xl max-h-[88vh] rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden relative">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <span className="text-xs text-slate-400 shrink-0">{nodeTitle} /</span>
            <input
              type="text"
              data-ignore-tsv-paste="true"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="text-base font-bold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none text-slate-900 dark:text-white flex-1"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={commitAndClose}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              保存并关闭
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Toolbar */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-[#0d1117] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setRows(prev => [...prev, columns.map(() => '')])}
              className="px-2.5 py-1 rounded-md bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> 新增行
            </button>
            <button
              type="button"
              onClick={() => {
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
              className="px-2.5 py-1 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-xs flex items-center gap-1"
              title="导入 JSON 对象数组（如 game/data/heroes.json）或 CSV"
            >
              <Upload className="w-3.5 h-3.5" /> 导入 JSON/CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-xs flex items-center gap-1"
              title="将当前表格导出为 JSON 数组"
            >
              <Download className="w-3.5 h-3.5" /> 导出 JSON
            </button>
            <span className="text-[11px] text-slate-400 flex items-center gap-1 ml-2">
              <ClipboardPaste className="w-3.5 h-3.5 text-indigo-400" />
              支持 Excel / WPS / 飞书粘贴；输入 <code className="font-mono text-cyan-400">@</code> 可引用节点或行
            </span>
            {pasteNotice && <span className="text-xs text-emerald-400 font-medium">{pasteNotice}</span>}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              data-ignore-tsv-paste="true"
              value={filterText}
              onChange={e => setFilterText(e.target.value)}
              placeholder="筛选表格内容..."
              className="pl-8 pr-3 py-1 rounded-md text-xs bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-auto p-4">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-[#1c222d]">
                <th className="w-10 px-2 py-2 border border-slate-300 dark:border-slate-700 text-slate-400">#</th>
                {columns.map((col, ci) => {
                  const colType = columnTypes[ci] ?? 'text';
                  return (
                    <th key={ci} className="border border-slate-300 dark:border-slate-700 p-1.5 min-w-[160px] align-top">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={col}
                          onChange={e => {
                            const next = [...columns];
                            next[ci] = e.target.value;
                            setColumns(next);
                          }}
                          className="w-full bg-transparent font-semibold text-slate-800 dark:text-slate-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          title="按此列排序"
                          onClick={() =>
                            setSortCol(prev =>
                              prev && prev.idx === ci ? { idx: ci, asc: !prev.asc } : { idx: ci, asc: true }
                            )
                          }
                          className="text-slate-400 hover:text-indigo-400"
                        >
                          <ArrowUpDown className="w-3 h-3" />
                        </button>
                        {columns.length > 1 && (
                          <button
                            type="button"
                            title="删除列"
                            onClick={() => {
                              setColumns(prev => prev.filter((_, i) => i !== ci));
                              setColumnTypes(prev => prev.filter((_, i) => i !== ci));
                              setRows(prev => prev.map(r => r.filter((_, i) => i !== ci)));
                            }}
                            className="text-slate-400 hover:text-red-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-1">
                        <select
                          value={colType}
                          onChange={e => {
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
                      </div>
                    </th>
                  );
                })}
                <th className="w-10 border border-slate-300 dark:border-slate-700" />
              </tr>
            </thead>
            <tbody>
              {visibleRowIndices.map((rowIdx, displayIdx) => (
                <tr key={rowIdx} className="hover:bg-slate-50 dark:hover:bg-[#1c222d]/40">
                  <td className="px-2 py-1.5 border border-slate-300 dark:border-slate-700 text-center text-slate-400 font-mono">
                    {displayIdx + 1}
                  </td>
                  {columns.map((_, ci) => {
                    const colType = columnTypes[ci] ?? 'text';
                    const cellVal = rows[rowIdx][ci] ?? '';
                    const isRef = /@[A-Za-z0-9_-]+/.test(cellVal);
                    return (
                      <td key={ci} className="border border-slate-300 dark:border-slate-700 p-0">
                        <div className="flex items-center group">
                          <input
                            type={colType === 'number' ? 'text' : 'text'}
                            inputMode={colType === 'number' ? 'decimal' : 'text'}
                            value={cellVal}
                            onChange={e => {
                              const val = e.target.value;
                              const next = rows.map(r => [...r]);
                              next[rowIdx][ci] = val;
                              setRows(next);
                              if (val.endsWith('@') && project) {
                                setRefPicker({ rowIdx, colIdx: ci, query: '' });
                              }
                            }}
                            className={`w-full px-2.5 py-1.5 bg-transparent focus:bg-indigo-500/10 focus:outline-none ${
                              colType === 'number'
                                ? 'font-mono text-right text-cyan-600 dark:text-cyan-300'
                                : colType === 'tag'
                                ? 'text-amber-600 dark:text-amber-300 font-medium'
                                : isRef
                                ? 'text-indigo-500 dark:text-indigo-300 font-mono'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          />
                          {project && (
                            <button
                              type="button"
                              onClick={() => setRefPicker({ rowIdx, colIdx: ci, query: '' })}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-slate-400 hover:text-cyan-400 shrink-0"
                              title="插入 @节点或表行引用"
                            >
                              <AtSign className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                  <td className="border border-slate-300 dark:border-slate-700 text-center">
                    <button
                      type="button"
                      onClick={() => setRows(prev => prev.filter((_, i) => i !== rowIdx))}
                      className="text-slate-400 hover:text-red-400 p-1"
                      title="删除行"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

      </div>

      {/* @Reference Picker Overlay (fixed outside modal card so it never covers header buttons) */}
      {refPicker && (
        <div
          onClick={e => e.stopPropagation()}
          className="fixed bottom-5 right-5 z-[60] w-80 rounded-xl bg-white dark:bg-[#161b22] border border-cyan-500/60 shadow-2xl overflow-hidden flex flex-col max-h-72"
        >
          <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
            <AtSign className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <input
              type="text"
              data-ignore-tsv-paste="true"
              autoFocus
              value={refPicker.query}
              onChange={e => setRefPicker({ ...refPicker, query: e.target.value })}
              placeholder="筛选节点 ID / 标题 / 表行..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
            <button type="button" onClick={() => setRefPicker(null)} className="text-slate-400 hover:text-slate-200">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5 text-xs">
            {filteredRefOptions.length === 0 ? (
              <div className="text-center text-slate-400 py-4 text-[11px]">无匹配引用</div>
            ) : (
              filteredRefOptions.map(opt => (
                <button
                  key={opt.token}
                  type="button"
                  onClick={() => applyRefToken(opt.token)}
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-cyan-500/15 text-left flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
                    <span className="truncate font-mono text-[11px]">{opt.label}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0 max-w-[90px] truncate">{opt.meta}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
