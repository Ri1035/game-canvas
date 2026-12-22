import React, { useMemo, useState } from 'react';
import { ArrowUpDown, ClipboardPaste, Plus, Search, Trash2, X } from 'lucide-react';
import type { TableBlock } from '../types/schema';

interface TableModalProps {
  block: TableBlock;
  nodeTitle: string;
  onSave: (patch: Partial<TableBlock>) => void;
  onClose: () => void;
}

export function parseTsvText(raw: string): string[][] {
  const normalizedText = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n+$/, '');
  if (!normalizedText) return [];
  return normalizedText.split('\n').map(line => line.split('\t'));
}

export const TableModal: React.FC<TableModalProps> = ({ block, nodeTitle, onSave, onClose }) => {
  const [title, setTitle] = useState(block.title);
  const [columns, setColumns] = useState<string[]>([...block.columns]);
  const [rows, setRows] = useState<string[][]>(block.rows.map(r => [...r]));
  const [filterText, setFilterText] = useState('');
  const [sortCol, setSortCol] = useState<{ idx: number; asc: boolean } | null>(null);
  const [pasteNotice, setPasteNotice] = useState('');

  const visibleRowIndices = useMemo(() => {
    let indices = rows.map((_, i) => i);
    if (filterText.trim()) {
      const q = filterText.trim().toLowerCase();
      indices = indices.filter(i => rows[i].some(cell => (cell ?? '').toLowerCase().includes(q)));
    }
    if (sortCol !== null) {
      const { idx, asc } = sortCol;
      indices.sort((a, b) => {
        const va = rows[a][idx] ?? '';
        const vb = rows[b][idx] ?? '';
        const na = parseFloat(va);
        const nb = parseFloat(vb);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) {
          return asc ? na - nb : nb - na;
        }
        return asc ? va.localeCompare(vb, 'zh-CN') : vb.localeCompare(va, 'zh-CN');
      });
    }
    return indices;
  }, [rows, filterText, sortCol]);

  const handlePasteTSV = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    // Allow normal single-cell paste without tabs/newlines
    if (!text.includes('\t') && !text.includes('\n')) return;
    e.preventDefault();

    const parsedRows = parseTsvText(text);
    if (parsedRows.length === 0) return;

    const maxCols = Math.max(columns.length, ...parsedRows.map(r => r.length));
    const nextCols = [...columns];
    while (nextCols.length < maxCols) nextCols.push(`列${nextCols.length + 1}`);

    const normalized = parsedRows.map(r => {
      const copy = [...r];
      while (copy.length < maxCols) copy.push('');
      return copy;
    });

    setColumns(nextCols);
    setRows(prev => [...prev, ...normalized]);
    setPasteNotice(`已从剪贴板粘贴追加 ${normalized.length} 行数据`);
    setTimeout(() => setPasteNotice(''), 2500);
  };

  const commitAndClose = () => {
    onSave({ title, columns, rows });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onPaste={handlePasteTSV}
    >
      <div className="w-full max-w-5xl max-h-[88vh] rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <span className="text-xs text-slate-400 shrink-0">{nodeTitle} /</span>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="text-base font-bold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none text-slate-900 dark:text-white flex-1"
            />
          </div>
          <div className="flex items-center gap-2">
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
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-[#0d1117] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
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
                setRows(prev => prev.map(r => [...r, '']));
              }}
              className="px-2.5 py-1 rounded-md bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> 新增列
            </button>
            <span className="text-[11px] text-slate-400 flex items-center gap-1 ml-2">
              <ClipboardPaste className="w-3.5 h-3.5 text-indigo-400" />
              支持从 Excel / WPS / 飞书直接 Ctrl+V 粘贴多行
            </span>
            {pasteNotice && <span className="text-xs text-emerald-400 font-medium">{pasteNotice}</span>}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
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
                {columns.map((col, ci) => (
                  <th key={ci} className="border border-slate-300 dark:border-slate-700 p-1.5 min-w-[140px]">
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
                            setRows(prev => prev.map(r => r.filter((_, i) => i !== ci)));
                          }}
                          className="text-slate-400 hover:text-red-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
                <th className="w-10 border border-slate-300 dark:border-slate-700" />
              </tr>
            </thead>
            <tbody>
              {visibleRowIndices.map((rowIdx, displayIdx) => (
                <tr key={rowIdx} className="hover:bg-slate-50 dark:hover:bg-[#1c222d]/40">
                  <td className="px-2 py-1.5 border border-slate-300 dark:border-slate-700 text-center text-slate-400 font-mono">
                    {displayIdx + 1}
                  </td>
                  {columns.map((_, ci) => (
                    <td key={ci} className="border border-slate-300 dark:border-slate-700 p-0">
                      <input
                        type="text"
                        value={rows[rowIdx][ci] ?? ''}
                        onChange={e => {
                          const next = rows.map(r => [...r]);
                          next[rowIdx][ci] = e.target.value;
                          setRows(next);
                        }}
                        className="w-full px-2.5 py-1.5 bg-transparent focus:bg-indigo-500/10 focus:outline-none text-slate-800 dark:text-slate-200"
                      />
                    </td>
                  ))}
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
    </div>
  );
};
