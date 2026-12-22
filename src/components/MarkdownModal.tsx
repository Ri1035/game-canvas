import React, { useEffect, useMemo, useState } from 'react';
import { Lock, PenLine, X } from 'lucide-react';
import type { MarkdownBlock, ProjectData } from '../types/schema';
import { RichMarkdownEditor } from './RichMarkdownEditor';

interface MarkdownModalProps {
  block: MarkdownBlock;
  nodeTitle: string;
  locked?: boolean;
  project?: ProjectData;
  onSave: (patch: Partial<MarkdownBlock>) => void;
  onJumpToShortId?: (shortId: string) => void;
  onClose: () => void;
}

export const MarkdownModal: React.FC<MarkdownModalProps> = ({
  block,
  nodeTitle,
  locked = false,
  project,
  onSave,
  onJumpToShortId,
  onClose
}) => {
  const [title, setTitle] = useState(block.title ?? '');
  const [content, setContent] = useState(block.content);

  const dirty = title !== (block.title ?? '') || content !== block.content;
  const lineCount = useMemo(() => (content ? content.split('\n').length : 0), [content]);
  const charCount = content.length;

  const requestClose = () => {
    if (dirty && !window.confirm('存在未保存的文档修改，确定放弃并关闭吗？')) {
      return;
    }
    onClose();
  };

  const commitAndClose = () => {
    onSave({ title, content });
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        commitAndClose();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={requestClose}
    >
      <div
        className="w-full max-w-4xl h-[84vh] rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <PenLine className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="text-xs text-slate-400 truncate max-w-[180px]">{nodeTitle}</span>
            <span className="text-slate-400">/</span>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="小节标题（选填）"
              className="flex-1 min-w-0 px-2.5 py-1 rounded-lg text-sm font-semibold bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
            />
            {dirty && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 shrink-0">
                未保存
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400"
            title="关闭 (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Red-line lock reminder */}
        {locked && (
          <div className="px-5 py-1.5 bg-rose-500/10 border-b border-rose-500/30 text-[11px] text-rose-500 dark:text-rose-300 flex items-center gap-1.5 shrink-0">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>此节点已标记为红线规格：保存后仍会保持锁定状态，请谨慎核对关键参数与公式。</span>
          </div>
        )}

        {/* WYSIWYG Editor Body */}
        <div className="flex-1 min-h-0 p-4 flex flex-col overflow-hidden">
          <RichMarkdownEditor
            value={content}
            onChange={setContent}
            project={project}
            onJumpToShortId={onJumpToShortId}
            autoFocus
            minHeightClass="min-h-[320px]"
          />
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1117] flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-mono text-slate-400">
            {lineCount} 行 · {charCount} 字符 · 选中文字弹出格式栏，输入 / 插入块，输入 @ 关联节点，Ctrl+S 保存
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={requestClose}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="button"
              onClick={commitAndClose}
              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              保存并关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
