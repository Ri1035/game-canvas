import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, History, Search, Upload, X } from 'lucide-react';
import type { SnapshotMeta } from '../types/schema';
import type { MarkdownImportPlan } from '../utils/markdownImporter';
import { estimatePromptTokens } from '../services/projectLinter';

interface SearchResultItem {
  canvasId: string;
  canvasName: string;
  nodeId: string;
  shortId: string;
  title: string;
  x: number;
  y: number;
}

interface SearchModalProps {
  query: string;
  results: SearchResultItem[];
  onChangeQuery: (val: string) => void;
  onSelect: (item: SearchResultItem) => void;
  onClose: () => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  query,
  results,
  onChangeQuery,
  onSelect,
  onClose
}) => (
  <div
    className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-20 p-4"
    onClick={onClose}
  >
    <div
      className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden"
      onClick={e => e.stopPropagation()}
    >
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <Search className="w-4 h-4 text-indigo-400" />
        <input
          autoFocus
          type="text"
          value={query}
          onChange={e => onChangeQuery(e.target.value)}
          placeholder="搜索节点 ID、标题、正文或表格内容..."
          className="flex-1 bg-transparent text-sm focus:outline-none"
        />
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-200">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="max-h-80 overflow-y-auto p-2 space-y-1">
        {results.length === 0 && (
          <div className="text-center text-xs text-slate-400 py-6">未找到匹配的节点</div>
        )}
        {results.map(item => (
          <button
            key={`${item.canvasId}_${item.nodeId}`}
            type="button"
            onClick={() => onSelect(item)}
            className="w-full px-3 py-2 rounded-lg hover:bg-indigo-500/15 text-left flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <span className="text-xs font-mono font-bold text-indigo-400 mr-2">{item.shortId}</span>
              <span className="text-xs font-medium">{item.title}</span>
            </div>
            <span className="text-[10px] text-slate-400 shrink-0">{item.canvasName}</span>
          </button>
        ))}
      </div>
    </div>
  </div>
);

interface SnapshotsModalProps {
  isReady: boolean;
  label: string;
  snapshots: SnapshotMeta[];
  onChangeLabel: (val: string) => void;
  onCreate: () => void;
  onRestore: (fileName: string) => void;
  onClose: () => void;
}

export const SnapshotsModal: React.FC<SnapshotsModalProps> = ({
  isReady,
  label,
  snapshots,
  onChangeLabel,
  onCreate,
  onRestore,
  onClose
}) => (
  <div
    className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
    onClick={onClose}
  >
    <div
      className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden"
      onClick={e => e.stopPropagation()}
    >
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold">
          <History className="w-4 h-4 text-purple-400" />
          <span>项目快照 (.snapshots)</span>
        </div>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-200">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 space-y-3">
        <div className="flex gap-2">
          <input
            type="text"
            value={label}
            onChange={e => onChangeLabel(e.target.value)}
            placeholder="快照备注（如：战斗数值初稿）"
            className="flex-1 px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={onCreate}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            创建快照
          </button>
        </div>
        <div className="max-h-64 overflow-y-auto space-y-1.5">
          {!isReady ? (
            <div className="text-xs text-slate-400 py-6 text-center">
              请先在桌面端选择本地项目目录以启用快照功能。
            </div>
          ) : snapshots.length === 0 ? (
            <div className="text-xs text-slate-400 py-6 text-center">暂无历史快照</div>
          ) : (
            snapshots.map(snap => (
              <div
                key={snap.fileName}
                className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{snap.label}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {new Date(snap.createdAtMs).toLocaleString()} · {(snap.sizeBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestore(snap.fileName)}
                  className="px-2.5 py-1 rounded bg-purple-600/20 hover:bg-purple-600/35 text-purple-500 dark:text-purple-300 text-xs shrink-0"
                >
                  回滚
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  </div>
);

interface ImportMarkdownModalProps {
  pasteText: string;
  plan: MarkdownImportPlan | null;
  onChangePasteText: (val: string) => void;
  onPickFiles: () => void;
  onParsePaste: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

export const ImportMarkdownModal: React.FC<ImportMarkdownModalProps> = ({
  pasteText,
  plan,
  onChangePasteText,
  onPickFiles,
  onParsePaste,
  onConfirm,
  onClose
}) => (
  <div
    className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    onClick={onClose}
  >
    <div
      className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
      onClick={e => e.stopPropagation()}
    >
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
        <div>
          <h3 className="text-sm font-bold">从 Markdown 反向同步回画布</h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            优先解析 <code className="font-mono">&lt;!-- node:ID --&gt;</code> 锚点（保留坐标、端口与图片）；未检测到锚点时自动按 <code className="font-mono">##</code> 标题拆卡导入。
          </p>
        </div>
        <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 space-y-3 overflow-y-auto flex-1 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPickFiles}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" /> 选择本地 .md 文件（支持多选）
          </button>
          <button
            type="button"
            onClick={onParsePaste}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            解析下方粘贴内容
          </button>
        </div>
        <textarea
          rows={6}
          value={pasteText}
          onChange={e => onChangePasteText(e.target.value)}
          placeholder="也可以直接在这里粘贴外部修改后的 Markdown 内容（需含 <!-- node:ID --> 锚点）..."
          className="w-full px-3 py-2 rounded-lg font-mono text-[11px] bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
        />
        {plan && (
          <div className="rounded-xl p-3 bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
            {plan.usedHeadingSplit && (
              <div className="px-2.5 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-[11px] text-indigo-600 dark:text-indigo-300">
                未检测到锚点，已按 <code>##</code> 二级标题自动拆卡导入（自动推断类型、状态与红线锁）。
              </div>
            )}
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              解析预览：将增量更新 <span className="text-indigo-500 dark:text-indigo-400">{plan.toUpdate.length}</span> 个节点，新增 <span className="text-emerald-500 dark:text-emerald-400">{plan.toAdd.length}</span> 个节点
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1">
              {plan.toUpdate.map(n => (
                <div key={`upd_${n.shortId}`} className="flex items-center justify-between px-2 py-1 rounded bg-indigo-500/10 text-[11px]">
                  <span className="truncate font-mono">[更新] {n.shortId} {n.title}</span>
                  <span className="text-[10px] text-slate-400 shrink-0">{n.blocks.length} 块</span>
                </div>
              ))}
              {plan.toAdd.map(n => (
                <div key={`add_${n.shortId}`} className="flex items-center justify-between px-2 py-1 rounded bg-emerald-500/10 text-[11px]">
                  <span className="truncate font-mono">[新增] {n.shortId} {n.title}</span>
                  <span className="text-[10px] text-slate-400 shrink-0">{n.canvasName ?? '当前画布'}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50 dark:bg-[#0d1117] shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-200 dark:hover:bg-slate-800"
        >
          取消
        </button>
        <button
          type="button"
          disabled={!plan || (plan.toUpdate.length === 0 && plan.toAdd.length === 0)}
          onClick={onConfirm}
          className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-45"
        >
          确认同步回画布
        </button>
      </div>
    </div>
  </div>
);

interface ExportPreviewModalProps {
  files: Record<string, string>;
  activeFile: string;
  summary: string;
  onSelectFile: (fname: string) => void;
  onClose: () => void;
}

export const ExportPreviewModal: React.FC<ExportPreviewModalProps> = ({
  files,
  activeFile,
  summary,
  onSelectFile,
  onClose
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const content = files[activeFile] ?? '';
  const stats = useMemo(() => estimatePromptTokens(content), [content]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        throw new Error('clipboard unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = content;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[85vh] rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold">Markdown 导出预览</h3>
            <p className="text-xs text-slate-400 mt-0.5 truncate">{summary}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              {stats.chars.toLocaleString()} 字符 · {stats.lines} 行 · 约 {stats.estimatedTokens.toLocaleString()} tokens
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? '已复制' : '复制全文'}</span>
            </button>
            <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex gap-1.5 px-4 py-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto shrink-0 bg-slate-50 dark:bg-[#0d1117]">
          {Object.keys(files).map(fname => (
            <button
              key={fname}
              type="button"
              onClick={() => onSelectFile(fname)}
              className={`px-2.5 py-1 rounded text-xs font-mono shrink-0 ${
                activeFile === fname
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {fname}
            </button>
          ))}
        </div>
        <pre className="flex-1 overflow-auto p-4 text-xs font-mono whitespace-pre-wrap bg-slate-50 dark:bg-[#0d1117] text-slate-800 dark:text-slate-200">
          {content}
        </pre>
      </div>
    </div>
  );
};
