import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Bold,
  CheckSquare,
  Code,
  Columns2,
  Eye,
  FileCode,
  Heading2,
  Italic,
  List,
  Lock,
  PenLine,
  Quote,
  X
} from 'lucide-react';
import type { MarkdownBlock, ProjectData } from '../types/schema';
import {
  buildRefOptions,
  detectActiveRefQuery,
  filterRefOptions,
  replaceRefTokenAtCursor
} from '../utils/refOptions';
import { MarkdownPreview } from './MarkdownPreview';
import { RefPickerPopover } from './RefPickerPopover';

interface MarkdownModalProps {
  block: MarkdownBlock;
  nodeTitle: string;
  locked?: boolean;
  project?: ProjectData;
  onSave: (patch: Partial<MarkdownBlock>) => void;
  onJumpToShortId?: (shortId: string) => void;
  onClose: () => void;
}

type ViewMode = 'split' | 'edit' | 'preview';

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
  const [mode, setMode] = useState<ViewMode>('split');
  const [refRange, setRefRange] = useState<{ start: number; end: number; query: string } | null>(null);
  const [refIndex, setRefIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const dirty = title !== (block.title ?? '') || content !== block.content;
  const lineCount = useMemo(() => content.split('\n').length, [content]);
  const charCount = content.length;

  const refOptions = useMemo(() => buildRefOptions(project), [project]);
  const filteredRefOptions = useMemo(
    () => (refRange ? filterRefOptions(refOptions, refRange.query) : []),
    [refOptions, refRange]
  );

  const requestClose = () => {
    if (dirty && !window.confirm('存在未保存的 Markdown 修改，确定放弃并关闭吗？')) {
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
        if (refRange) {
          e.preventDefault();
          setRefRange(null);
        } else {
          e.preventDefault();
          requestClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const applyEdit = (nextText: string, selStart: number, selEnd = selStart) => {
    setContent(nextText);
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(selStart, selEnd);
      }
    });
  };

  const wrapSelection = (before: string, after: string, fallback: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || fallback;
    const next = `${content.slice(0, start)}${before}${selected}${after}${content.slice(end)}`;
    applyEdit(next, start + before.length, start + before.length + selected.length);
  };

  const prefixLine = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const lineStart = content.lastIndexOf('\n', start - 1) + 1;
    const next = `${content.slice(0, lineStart)}${prefix}${content.slice(lineStart)}`;
    applyEdit(next, start + prefix.length);
  };

  const openManualRefPicker = () => {
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart;
    const next = `${content.slice(0, pos)}@${content.slice(pos)}`;
    setContent(next);
    setRefRange({ start: pos, end: pos + 1, query: '' });
    setRefIndex(0);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos + 1, pos + 1);
    });
  };

  const applyRefToken = (token: string) => {
    if (!refRange) return;
    const { nextText, nextCursor } = replaceRefTokenAtCursor(content, refRange.start, refRange.end, token);
    setRefRange(null);
    applyEdit(nextText, nextCursor);
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const pos = e.target.selectionStart ?? val.length;
    setContent(val);
    if (project) {
      const detected = detectActiveRefQuery(val, pos);
      setRefRange(detected);
      if (detected) setRefIndex(0);
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (refRange && filteredRefOptions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setRefIndex(i => (i + 1) % filteredRefOptions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setRefIndex(i => (i - 1 + filteredRefOptions.length) % filteredRefOptions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applyRefToken(filteredRefOptions[Math.min(refIndex, filteredRefOptions.length - 1)].token);
        return;
      }
    }

    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      wrapSelection('**', '**', '加粗文本');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      wrapSelection('*', '*', '斜体文本');
      return;
    }

    // Tab / Shift+Tab indent lines
    if (e.key === 'Tab') {
      e.preventDefault();
      const lineStart = content.lastIndexOf('\n', start - 1) + 1;
      const lineEndIdx = content.indexOf('\n', end);
      const blockEnd = lineEndIdx === -1 ? content.length : lineEndIdx;
      const chunk = content.slice(lineStart, blockEnd);
      if (e.shiftKey) {
        const updated = chunk
          .split('\n')
          .map(l => (l.startsWith('  ') ? l.slice(2) : l.startsWith('\t') ? l.slice(1) : l))
          .join('\n');
        const next = `${content.slice(0, lineStart)}${updated}${content.slice(blockEnd)}`;
        const diff = chunk.length - updated.length;
        applyEdit(next, Math.max(lineStart, start - Math.min(2, diff)), Math.max(lineStart, end - diff));
      } else {
        const lines = chunk.split('\n');
        const updated = lines.map(l => `  ${l}`).join('\n');
        const next = `${content.slice(0, lineStart)}${updated}${content.slice(blockEnd)}`;
        applyEdit(next, start + 2, end + lines.length * 2);
      }
      return;
    }

    // Enter auto-continues lists and checklists
    if (e.key === 'Enter' && !e.shiftKey && start === end) {
      const lineStart = content.lastIndexOf('\n', start - 1) + 1;
      const currentLine = content.slice(lineStart, start);
      const checkMatch = /^(\s*[-*]\s+\[[ xX]\]\s+)(.*)$/.exec(currentLine);
      if (checkMatch) {
        e.preventDefault();
        if (!checkMatch[2].trim()) {
          applyEdit(`${content.slice(0, lineStart)}${content.slice(start)}`, lineStart);
        } else {
          const insert = `\n${checkMatch[1].replace(/\[[xX]\]/, '[ ]')}`;
          applyEdit(`${content.slice(0, start)}${insert}${content.slice(start)}`, start + insert.length);
        }
        return;
      }
      const ulMatch = /^(\s*[-*]\s+)(.*)$/.exec(currentLine);
      if (ulMatch) {
        e.preventDefault();
        if (!ulMatch[2].trim()) {
          applyEdit(`${content.slice(0, lineStart)}${content.slice(start)}`, lineStart);
        } else {
          const insert = `\n${ulMatch[1]}`;
          applyEdit(`${content.slice(0, start)}${insert}${content.slice(start)}`, start + insert.length);
        }
        return;
      }
      const olMatch = /^(\s*)(\d+)([.)]\s+)(.*)$/.exec(currentLine);
      if (olMatch) {
        e.preventDefault();
        if (!olMatch[4].trim()) {
          applyEdit(`${content.slice(0, lineStart)}${content.slice(start)}`, lineStart);
        } else {
          const insert = `\n${olMatch[1]}${parseInt(olMatch[2], 10) + 1}${olMatch[3]}`;
          applyEdit(`${content.slice(0, start)}${insert}${content.slice(start)}`, start + insert.length);
        }
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={requestClose}
    >
      <div
        className="w-full max-w-5xl h-[84vh] rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="text-xs text-slate-400 shrink-0">{nodeTitle} /</span>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Markdown 小节标题（选填）"
              className="text-base font-bold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none text-slate-900 dark:text-white flex-1 min-w-0"
            />
            {dirty && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 shrink-0">
                未保存
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden text-[11px]">
              {(
                [
                  ['edit', '编辑', <PenLine key="e" className="w-3 h-3" />],
                  ['split', '分屏', <Columns2 key="s" className="w-3 h-3" />],
                  ['preview', '预览', <Eye key="p" className="w-3 h-3" />]
                ] as const
              ).map(([m, label, icon]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-2 py-1 flex items-center gap-1 ${
                    mode === m
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {icon}
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={commitAndClose}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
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
            此节点已标记为红线规格：外部 Agent 补丁默认禁止改动；手动修改保存后仍可通过 Ctrl+Z 撤销。
          </div>
        )}

        {/* Formatting Toolbar */}
        {mode !== 'preview' && (
          <div className="px-4 py-1.5 bg-slate-50 dark:bg-[#0d1117] border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 flex-wrap shrink-0">
            {[
              { icon: <Heading2 className="w-3.5 h-3.5" />, title: '二级标题', action: () => prefixLine('## ') },
              { icon: <Bold className="w-3.5 h-3.5" />, title: '加粗 (Ctrl+B)', action: () => wrapSelection('**', '**', '加粗文本') },
              { icon: <Italic className="w-3.5 h-3.5" />, title: '斜体 (Ctrl+I)', action: () => wrapSelection('*', '*', '斜体文本') },
              { icon: <Code className="w-3.5 h-3.5" />, title: '行内代码', action: () => wrapSelection('`', '`', 'code') },
              { icon: <List className="w-3.5 h-3.5" />, title: '无序列表', action: () => prefixLine('- ') },
              { icon: <CheckSquare className="w-3.5 h-3.5" />, title: '复选框待办', action: () => prefixLine('- [ ] ') },
              { icon: <Quote className="w-3.5 h-3.5" />, title: '引用块', action: () => prefixLine('> ') },
              { icon: <FileCode className="w-3.5 h-3.5" />, title: '代码块', action: () => wrapSelection('```\n', '\n```', '// 代码') }
            ].map(btn => (
              <button
                key={btn.title}
                type="button"
                onClick={btn.action}
                title={btn.title}
                className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                {btn.icon}
              </button>
            ))}
            {project && (
              <button
                type="button"
                onClick={openManualRefPicker}
                title="插入跨画布 @引用（也可直接输入 @）"
                className="ml-1 px-2 py-1 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[11px] flex items-center gap-1"
              >
                <AtSign className="w-3 h-3" /> 引用节点
              </button>
            )}
            <span className="ml-auto text-[10px] text-slate-400">
              Tab 缩进 · Enter 续写列表 · 输入 @ 补全引用
            </span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 flex divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {mode !== 'preview' && (
            <textarea
              ref={textareaRef}
              autoFocus
              value={content}
              onChange={handleTextareaChange}
              onKeyDown={handleTextareaKeyDown}
              onClick={e => {
                if (project) {
                  const detected = detectActiveRefQuery(content, e.currentTarget.selectionStart ?? 0);
                  setRefRange(detected);
                }
              }}
              placeholder="支持标题、列表、复选框、引用、代码块、**粗体**、*斜体*、~~删除线~~、`行内代码` 与 @引用..."
              className={`h-full p-4 bg-white dark:bg-[#0d1117] font-mono text-xs leading-6 resize-none focus:outline-none text-slate-800 dark:text-slate-100 ${
                mode === 'split' ? 'w-1/2' : 'w-full'
              }`}
            />
          )}
          {mode !== 'edit' && (
            <div
              className={`h-full overflow-y-auto p-5 bg-slate-50/50 dark:bg-[#161b22] ${
                mode === 'split' ? 'w-1/2' : 'w-full'
              }`}
            >
              <MarkdownPreview content={content} onJumpToShortId={onJumpToShortId} />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1117] flex items-center justify-between text-[11px] text-slate-400 shrink-0">
          <span>{lineCount} 行 · {charCount} 字符</span>
          <span>保存后支持在主画布按 Ctrl+Z 整段撤回</span>
        </div>
      </div>

      {refRange && project && (
        <RefPickerPopover
          options={filteredRefOptions}
          query={refRange.query}
          activeIndex={Math.min(refIndex, Math.max(0, filteredRefOptions.length - 1))}
          positionStyle={{ bottom: 96, right: 44 }}
          onChangeActiveIndex={setRefIndex}
          onSelect={applyRefToken}
          onClose={() => setRefRange(null)}
        />
      )}
    </div>
  );
};
