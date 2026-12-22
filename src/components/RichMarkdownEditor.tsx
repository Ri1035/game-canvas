import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  AtSign,
  Bold,
  CheckSquare,
  Code,
  Code2,
  Eye,
  FileCode,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  RemoveFormatting,
  Strikethrough
} from 'lucide-react';
import type { ProjectData } from '../types/schema';
import {
  buildRefOptions,
  detectActiveRefQuery,
  filterRefOptions,
  replaceRefTokenAtCursor
} from '../utils/refOptions';
import {
  createRichMarkdownExtensions,
  detectActiveSlashQuery,
  filterSlashCommands,
  normalizeTiptapMarkdown,
  type SlashCommandItem
} from '../utils/richMarkdownExtensions';
import { RefPickerPopover } from './RefPickerPopover';

interface RichMarkdownEditorProps {
  value: string;
  onChange: (markdown: string) => void;
  project?: ProjectData;
  onJumpToShortId?: (shortId: string) => void;
  placeholder?: string;
  compact?: boolean;
  autoFocus?: boolean;
  minHeightClass?: string;
  maxHeightClass?: string;
  resizableHeight?: boolean;
  heightPx?: number | null;
  onHeightChange?: (height: number | null) => void;
}

interface FloatingPos {
  top: number;
  left: number;
}

interface RichRefRange {
  from: number;
  to: number;
  query: string;
}

interface SlashRange {
  from: number;
  to: number;
  query: string;
}

const BUBBLE_MENU_OPTIONS = { placement: 'top' as const, offset: 8 };

const shouldShowBubbleMenu = ({
  editor: ed,
  state
}: {
  editor: { isActive: (name: string) => boolean };
  state: { selection: { empty: boolean } };
}) => {
  if (state.selection.empty || ed.isActive('codeBlock')) return false;
  return true;
};

export const RichMarkdownEditor: React.FC<RichMarkdownEditorProps> = ({
  value,
  onChange,
  project,
  onJumpToShortId,
  placeholder = '直接写作，选中文字弹出格式栏，输入 / 插入块，输入 @ 关联节点...',
  compact = false,
  autoFocus = false,
  minHeightClass = 'min-h-[150px]',
  maxHeightClass = '',
  resizableHeight = false,
  heightPx = null,
  onHeightChange
}) => {
  const [sourceMode, setSourceMode] = useState(false);
  const [dragHeightPx, setDragHeightPx] = useState<number | null>(null);
  const bodyWrapRef = useRef<HTMLDivElement | null>(null);
  const [richRefRange, setRichRefRange] = useState<RichRefRange | null>(null);
  const [slashRange, setSlashRange] = useState<SlashRange | null>(null);
  const [menuPos, setMenuPos] = useState<FloatingPos>({ top: 0, left: 0 });
  const [refIndex, setRefIndex] = useState(0);
  const [slashIndex, setSlashIndex] = useState(0);

  // Source-mode @ref completion state
  const [sourceRefRange, setSourceRefRange] = useState<{ start: number; end: number; query: string } | null>(null);
  const [sourceRefIndex, setSourceRefIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const sourceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastEmittedRef = useRef<string>(value);
  const composingRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const refOptions = useMemo(() => buildRefOptions(project), [project]);
  const filteredRichRefs = useMemo(
    () => (richRefRange ? filterRefOptions(refOptions, richRefRange.query) : []),
    [refOptions, richRefRange]
  );
  const filteredSourceRefs = useMemo(
    () => (sourceRefRange ? filterRefOptions(refOptions, sourceRefRange.query) : []),
    [refOptions, sourceRefRange]
  );
  const filteredSlashItems = useMemo(
    () => (slashRange ? filterSlashCommands(slashRange.query) : []),
    [slashRange]
  );

  // Keep latest menu states accessible inside ProseMirror keydown handler
  const slashStateRef = useRef({
    range: slashRange,
    items: filteredSlashItems,
    index: slashIndex
  });
  slashStateRef.current = { range: slashRange, items: filteredSlashItems, index: slashIndex };

  const refStateRef = useRef({
    range: richRefRange,
    items: filteredRichRefs,
    index: refIndex
  });
  refStateRef.current = { range: richRefRange, items: filteredRichRefs, index: refIndex };

  const extensions = useMemo(() => createRichMarkdownExtensions(placeholder), [placeholder]);

  const editor = useEditor({
    extensions,
    content: value || '',
    contentType: 'markdown',
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: `koka-tiptap focus:outline-none ${minHeightClass}`
      },
      handleDOMEvents: {
        compositionstart: () => {
          composingRef.current = true;
          return false;
        },
        compositionend: () => {
          composingRef.current = false;
          return false;
        }
      },
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const chip = target?.closest?.('[data-node-ref]') as HTMLElement | null;
        if (chip && onJumpToShortId) {
          const refId = chip.getAttribute('data-ref-id');
          if (refId) {
            event.preventDefault();
            onJumpToShortId(refId);
            return true;
          }
        }
        return false;
      },
      handleKeyDown: (_view, event) => {
        if (composingRef.current || event.isComposing) return false;

        const rState = refStateRef.current;
        if (rState.range && rState.items.length > 0) {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setRefIndex(i => (i + 1) % rState.items.length);
            return true;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setRefIndex(i => (i - 1 + rState.items.length) % rState.items.length);
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            event.preventDefault();
            const chosen = rState.items[Math.min(rState.index, rState.items.length - 1)];
            if (chosen) applyRichRefChoice(chosen.token);
            return true;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setRichRefRange(null);
            return true;
          }
        }

        const sState = slashStateRef.current;
        if (sState.range && sState.items.length > 0) {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setSlashIndex(i => (i + 1) % sState.items.length);
            return true;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setSlashIndex(i => (i - 1 + sState.items.length) % sState.items.length);
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            event.preventDefault();
            const chosen = sState.items[Math.min(sState.index, sState.items.length - 1)];
            if (chosen) executeSlashCommand(chosen);
            return true;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setSlashRange(null);
            return true;
          }
        }

        return false;
      }
    },
    onUpdate: ({ editor: ed }) => {
      const nextMd = normalizeTiptapMarkdown(ed.getMarkdown());
      if (nextMd !== lastEmittedRef.current) {
        lastEmittedRef.current = nextMd;
        onChangeRef.current(nextMd);
      }
      if (!composingRef.current) {
        syncFloatingMenus(ed);
      }
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (!composingRef.current) {
        syncFloatingMenus(ed);
      }
    }
  });

  const computeCaretPos = (ed: NonNullable<typeof editor>): FloatingPos => {
    try {
      const coords = ed.view.coordsAtPos(ed.state.selection.from);
      const top = Math.min(Math.max(48, coords.bottom + 6), Math.max(48, window.innerHeight - 280));
      const left = Math.min(Math.max(12, coords.left), Math.max(12, window.innerWidth - 336));
      return { top, left };
    } catch {
      const rect = containerRef.current?.getBoundingClientRect();
      return {
        top: Math.min((rect?.top ?? 120) + 48, window.innerHeight - 280),
        left: Math.min((rect?.left ?? 200) + 12, window.innerWidth - 336)
      };
    }
  };

  const syncFloatingMenus = (ed: NonNullable<typeof editor>) => {
    const { selection } = ed.state;
    if (!selection.empty || ed.isActive('codeBlock')) {
      setRichRefRange(prev => (prev === null ? prev : null));
      setSlashRange(prev => (prev === null ? prev : null));
      return;
    }

    const $from = selection.$from;
    const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\uFFFC', '\uFFFC');

    const refHit = detectActiveRefQuery(textBefore, textBefore.length);
    if (refHit) {
      const matchLen = refHit.end - refHit.start;
      setSlashRange(prev => (prev === null ? prev : null));
      setRichRefRange({ from: selection.from - matchLen, to: selection.from, query: refHit.query });
      setRefIndex(0);
      setMenuPos(computeCaretPos(ed));
      return;
    }
    setRichRefRange(prev => (prev === null ? prev : null));

    const slashHit = detectActiveSlashQuery(textBefore);
    if (slashHit) {
      setSlashRange({
        from: selection.from - slashHit.matchLength,
        to: selection.from,
        query: slashHit.query
      });
      setSlashIndex(0);
      setMenuPos(computeCaretPos(ed));
      return;
    }
    setSlashRange(prev => (prev === null ? prev : null));
  };

  const applyRichRefChoice = (token: string) => {
    if (!editor) return;
    const range = refStateRef.current.range;
    const refId = token.replace(/^@/, '');
    const chain = editor.chain().focus();
    if (range) {
      chain.deleteRange({ from: range.from, to: range.to });
    }
    chain
      .insertContent([
        { type: 'nodeRef', attrs: { refId } },
        { type: 'text', text: ' ' }
      ])
      .run();
    setRichRefRange(null);
  };

  const executeSlashCommand = (cmd: SlashCommandItem) => {
    if (!editor) return;
    const range = slashStateRef.current.range;
    const chain = editor.chain().focus();
    if (range) {
      chain.deleteRange({ from: range.from, to: range.to });
    }
    switch (cmd.id) {
      case 'h2':
        chain.toggleHeading({ level: 2 }).run();
        break;
      case 'h3':
        chain.toggleHeading({ level: 3 }).run();
        break;
      case 'bullet':
        chain.toggleBulletList().run();
        break;
      case 'ordered':
        chain.toggleOrderedList().run();
        break;
      case 'task':
        chain.toggleTaskList().run();
        break;
      case 'quote':
        chain.toggleBlockquote().run();
        break;
      case 'codeblock':
        chain.toggleCodeBlock().run();
        break;
      case 'hr':
        chain.setHorizontalRule().run();
        break;
      case 'ref':
        chain.insertContent('@').run();
        setSlashRange(null);
        window.requestAnimationFrame(() => {
          if (editor) syncFloatingMenus(editor);
        });
        return;
    }
    setSlashRange(null);
  };

  // Sync external value changes (node switch, global Ctrl+Z undo, MD import, agent patch)
  useEffect(() => {
    if (!editor) return;
    const normalizedIncoming = normalizeTiptapMarkdown(value || '');
    if (value === lastEmittedRef.current || normalizedIncoming === lastEmittedRef.current) {
      return;
    }
    lastEmittedRef.current = value;
    editor.commands.setContent(value || '', { contentType: 'markdown', emitUpdate: false });
    setRichRefRange(null);
    setSlashRange(null);
  }, [editor, value]);

  // Auto focus when explicitly requested (e.g. double-clicking a canvas card block)
  useEffect(() => {
    if (!autoFocus) return;
    if (sourceMode) {
      sourceTextareaRef.current?.focus();
    } else if (editor) {
      window.requestAnimationFrame(() => {
        editor.commands.focus('end');
      });
    }
  }, [autoFocus, editor, sourceMode]);

  const handleToggleSourceMode = () => {
    setRichRefRange(null);
    setSlashRange(null);
    setSourceRefRange(null);
    if (sourceMode && editor) {
      lastEmittedRef.current = value;
      editor.commands.setContent(value || '', { contentType: 'markdown', emitUpdate: false });
    }
    setSourceMode(prev => !prev);
  };

  const handleSourceChange = (nextText: string, cursorPos: number) => {
    lastEmittedRef.current = nextText;
    onChange(nextText);
    const active = detectActiveRefQuery(nextText, cursorPos);
    setSourceRefRange(active);
    setSourceRefIndex(0);
  };

  const handleSelectSourceRef = (token: string) => {
    if (!sourceRefRange) return;
    const { nextText, nextCursor } = replaceRefTokenAtCursor(
      value,
      sourceRefRange.start,
      sourceRefRange.end,
      token
    );
    lastEmittedRef.current = nextText;
    onChange(nextText);
    setSourceRefRange(null);
    window.requestAnimationFrame(() => {
      const el = sourceTextareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const triggerInsertRef = () => {
    if (sourceMode) {
      const el = sourceTextareaRef.current;
      if (!el) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = `${value.slice(0, start)}@${value.slice(end)}`;
      handleSourceChange(next, start + 1);
      window.requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + 1, start + 1);
      });
    } else if (editor) {
      editor.chain().focus().insertContent('@').run();
      window.requestAnimationFrame(() => {
        syncFloatingMenus(editor);
      });
    }
  };

  const toolBtnCls = (active?: boolean) =>
    `p-1 rounded transition-colors ${
      active
        ? 'bg-indigo-600 text-white'
        : 'text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
    }`;

  const bubbleBtnCls = (active?: boolean) =>
    `p-1.5 rounded-md transition-colors ${
      active
        ? 'bg-indigo-600 text-white'
        : 'text-slate-200 hover:bg-slate-700'
    }`;

  const effectiveBodyHeight = dragHeightPx ?? heightPx;

  const handleStartResizeHeight = (e: React.MouseEvent) => {
    if (!resizableHeight) return;
    e.preventDefault();
    const startY = e.clientY;
    const measured = bodyWrapRef.current?.getBoundingClientRect().height ?? 220;
    const startH = effectiveBodyHeight ?? Math.max(160, Math.round(measured));
    let latest = startH;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'ns-resize';

    const onMove = (ev: MouseEvent) => {
      latest = Math.min(1200, Math.max(150, Math.round(startH + (ev.clientY - startY))));
      setDragHeightPx(latest);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      setDragHeightPx(null);
      onHeightChange?.(latest);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      ref={containerRef}
      className="relative rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#161b22] flex flex-col min-h-0"
    >
      {/* Compact Formatting Toolbar + Source Toggle */}
      <div className="px-2 py-1 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0d1117]/80 rounded-t-lg flex items-center justify-between gap-1 flex-wrap shrink-0">
        {!sourceMode && editor ? (
          <div className="flex items-center gap-0.5 flex-wrap">
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              className={toolBtnCls(editor.isActive('heading', { level: 2 }))}
              title="二级标题 (##)"
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              className={toolBtnCls(editor.isActive('heading', { level: 3 }))}
              title="三级标题 (###)"
            >
              <Heading3 className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-3.5 bg-slate-300 dark:bg-slate-700 mx-0.5" />
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBold().run()}
              className={toolBtnCls(editor.isActive('bold'))}
              title="加粗 (Ctrl+B)"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className={toolBtnCls(editor.isActive('italic'))}
              title="斜体 (Ctrl+I)"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              className={toolBtnCls(editor.isActive('strike'))}
              title="删除线"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleCode().run()}
              className={toolBtnCls(editor.isActive('code'))}
              title="行内代码"
            >
              <Code className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-3.5 bg-slate-300 dark:bg-slate-700 mx-0.5" />
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              className={toolBtnCls(editor.isActive('bulletList'))}
              title="无序列表"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              className={toolBtnCls(editor.isActive('orderedList'))}
              title="有序列表"
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleTaskList().run()}
              className={toolBtnCls(editor.isActive('taskList'))}
              title="待办复选框"
            >
              <CheckSquare className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              className={toolBtnCls(editor.isActive('blockquote'))}
              title="引用块"
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              className={toolBtnCls(editor.isActive('codeBlock'))}
              title="代码块"
            >
              <FileCode className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
              className={toolBtnCls(false)}
              title="分割线"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            {project && (
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={triggerInsertRef}
                className="px-1.5 py-0.5 rounded text-[10px] font-mono text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/15 flex items-center gap-0.5"
                title="插入跨画布节点或表格行 @引用"
              >
                <AtSign className="w-3 h-3" />
                引用
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
            <span>Markdown 源码模式</span>
            {project && (
              <button
                type="button"
                onClick={triggerInsertRef}
                className="px-1.5 py-0.5 rounded text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/15 flex items-center gap-0.5"
                title="插入 @引用"
              >
                <AtSign className="w-3 h-3" />
                引用
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleToggleSourceMode}
          className={`px-1.5 py-0.5 rounded text-[10px] flex items-center gap-1 border transition-colors shrink-0 ${
            sourceMode
              ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 font-semibold'
              : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-indigo-400'
          }`}
          title={sourceMode ? '切换回所见即所得富文本写作' : '切换为原生 Markdown 源码（适合批量粘贴）'}
        >
          {sourceMode ? <Eye className="w-3 h-3" /> : <Code2 className="w-3 h-3" />}
          <span>{sourceMode ? '富文本' : 'MD 源码'}</span>
        </button>
      </div>

      {/* BubbleMenu on text selection (WYSIWYG mode only) */}
      {!sourceMode && editor && (
        <BubbleMenu
          editor={editor}
          options={BUBBLE_MENU_OPTIONS}
          shouldShow={shouldShowBubbleMenu}
        >
          <div className="flex items-center gap-0.5 px-1.5 py-1 rounded-xl bg-slate-900/95 text-slate-100 border border-slate-700 shadow-2xl backdrop-blur">
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              className={bubbleBtnCls(editor.isActive('heading', { level: 2 }))}
              title="二级标题"
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBold().run()}
              className={bubbleBtnCls(editor.isActive('bold'))}
              title="加粗"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className={bubbleBtnCls(editor.isActive('italic'))}
              title="斜体"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              className={bubbleBtnCls(editor.isActive('strike'))}
              title="删除线"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleCode().run()}
              className={bubbleBtnCls(editor.isActive('code'))}
              title="行内代码"
            >
              <Code className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              className={bubbleBtnCls(editor.isActive('blockquote'))}
              title="引用"
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleTaskList().run()}
              className={bubbleBtnCls(editor.isActive('taskList'))}
              title="待办"
            >
              <CheckSquare className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
              className={bubbleBtnCls(false)}
              title="清除格式"
            >
              <RemoveFormatting className="w-3.5 h-3.5" />
            </button>
          </div>
        </BubbleMenu>
      )}

      {/* Editor Body */}
      {sourceMode ? (
        <div
          ref={bodyWrapRef}
          style={effectiveBodyHeight ? { height: effectiveBodyHeight } : undefined}
          className={`relative flex flex-col min-h-0 ${effectiveBodyHeight ? 'shrink-0' : 'flex-1'}`}
        >
          <textarea
            ref={sourceTextareaRef}
            rows={effectiveBodyHeight ? undefined : compact ? Math.min(18, Math.max(7, value.split('\n').length + 1)) : 18}
            value={value}
            onChange={e => handleSourceChange(e.target.value, e.target.selectionStart)}
            onClick={e => {
              const target = e.currentTarget;
              setSourceRefRange(detectActiveRefQuery(target.value, target.selectionStart));
            }}
            onKeyDown={e => {
              if (sourceRefRange && filteredSourceRefs.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setSourceRefIndex(i => (i + 1) % filteredSourceRefs.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSourceRefIndex(i => (i - 1 + filteredSourceRefs.length) % filteredSourceRefs.length);
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  const chosen = filteredSourceRefs[Math.min(sourceRefIndex, filteredSourceRefs.length - 1)];
                  if (chosen) handleSelectSourceRef(chosen.token);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setSourceRefRange(null);
                  return;
                }
              }
            }}
            placeholder="支持标准 Markdown 语法，输入 @ 补全节点或表格行..."
            className={`w-full flex-1 px-3 py-2.5 text-xs font-mono leading-relaxed bg-transparent focus:outline-none ${
              resizableHeight ? 'resize-none' : 'resize-y'
            } ${minHeightClass} ${maxHeightClass}`}
          />
          {sourceRefRange && filteredSourceRefs.length > 0 && (
            <RefPickerPopover
              options={filteredSourceRefs}
              query={sourceRefRange.query}
              activeIndex={sourceRefIndex}
              positionStyle={{
                top: Math.min(
                  (sourceTextareaRef.current?.getBoundingClientRect().top ?? 180) + 42,
                  window.innerHeight - 270
                ),
                left: Math.min(
                  (sourceTextareaRef.current?.getBoundingClientRect().left ?? 180) + 12,
                  window.innerWidth - 336
                )
              }}
              onChangeActiveIndex={setSourceRefIndex}
              onSelect={handleSelectSourceRef}
              onClose={() => setSourceRefRange(null)}
            />
          )}
        </div>
      ) : (
        <div
          ref={bodyWrapRef}
          style={effectiveBodyHeight ? { height: effectiveBodyHeight } : undefined}
          className={`overflow-y-auto px-3 py-2.5 cursor-text ${compact ? 'koka-tiptap-compact' : ''} ${
            effectiveBodyHeight ? 'shrink-0' : `flex-1 ${minHeightClass}`
          } ${maxHeightClass}`}
          onClick={e => {
            if (e.target === e.currentTarget && editor) {
              editor.commands.focus('end');
            }
          }}
        >
          <EditorContent editor={editor} />
        </div>
      )}

      {resizableHeight && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="上下拖动拉长或调高编辑区"
          title="按住上下拖动拉长编辑区（双击恢复自适应高度）"
          onMouseDown={handleStartResizeHeight}
          onDoubleClick={() => onHeightChange?.(null)}
          className={`group h-2.5 rounded-b-lg border-t border-slate-200/80 dark:border-slate-800/90 flex items-center justify-center cursor-ns-resize transition-colors select-none shrink-0 ${
            dragHeightPx !== null
              ? 'bg-indigo-500/20'
              : 'bg-slate-50/60 dark:bg-[#0d1117]/60 hover:bg-indigo-500/15'
          }`}
        >
          <span
            className={`w-10 h-1 rounded-full transition-colors ${
              dragHeightPx !== null
                ? 'bg-indigo-500'
                : 'bg-slate-300 dark:bg-slate-600 group-hover:bg-indigo-400'
            }`}
          />
        </div>
      )}

      {/* Floating @ref Picker in WYSIWYG mode */}
      {!sourceMode && richRefRange && filteredRichRefs.length > 0 && (
        <RefPickerPopover
          options={filteredRichRefs}
          query={richRefRange.query}
          activeIndex={refIndex}
          positionStyle={{ top: menuPos.top, left: menuPos.left }}
          onChangeActiveIndex={setRefIndex}
          onSelect={applyRichRefChoice}
          onClose={() => setRichRefRange(null)}
        />
      )}

      {/* Floating / Slash Command Menu in WYSIWYG mode */}
      {!sourceMode && slashRange && filteredSlashItems.length > 0 && (
        <div
          className="fixed z-[70] w-64 max-h-64 overflow-y-auto rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl p-1 text-xs"
          style={{ top: menuPos.top, left: menuPos.left }}
        >
          <div className="px-2 py-1 text-[10px] text-slate-400 border-b border-slate-200 dark:border-slate-800 mb-1 flex items-center justify-between">
            <span>快捷插块命令 (/)</span>
            <span className="font-mono">↑↓ Enter</span>
          </div>
          {filteredSlashItems.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onMouseDown={e => {
                e.preventDefault();
                executeSlashCommand(item);
              }}
              onMouseEnter={() => setSlashIndex(idx)}
              className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 ${
                idx === slashIndex
                  ? 'bg-indigo-600 text-white'
                  : 'hover:bg-indigo-500/15 text-slate-700 dark:text-slate-200'
              }`}
            >
              <div className="min-w-0">
                <div className="font-semibold text-[11px]">{item.label}</div>
                <div className={`text-[10px] truncate ${idx === slashIndex ? 'text-indigo-100' : 'text-slate-400'}`}>
                  {item.desc}
                </div>
              </div>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                  idx === slashIndex
                    ? 'bg-indigo-500/60 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.shortcut}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
