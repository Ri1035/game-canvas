import { Node, mergeAttributes, type AnyExtension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import { Markdown } from '@tiptap/markdown';

// Matches @SHORT-ID or @SHORT-ID:rowKey (including multi-segment prefixes like @PTR-DATA-03:fireball)
// while skipping emails or word-attached @ characters.
const REF_START_RE =
  /(?:^|[^\w.])(@[A-Z][A-Z0-9_-]*-\d+[A-Za-z0-9_-]*(?::[^\s,;，；、。！？()（）[\]【】"'`“”‘’<>]+)?)/;
const REF_HEAD_RE =
  /^@([A-Z][A-Z0-9_-]*-\d+[A-Za-z0-9_-]*(?::[^\s,;，；、。！？()（）[\]【】"'`“”‘’<>]+)?)/;

export const NodeRefExtension = Node.create({
  name: 'nodeRef',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      refId: {
        default: '',
        parseHTML: el =>
          el.getAttribute('data-ref-id') || (el.textContent || '').replace(/^@/, ''),
        renderHTML: attrs => ({ 'data-ref-id': attrs.refId })
      }
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-node-ref]' }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const refId = String(node.attrs.refId || '');
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-node-ref': 'true',
        'data-ref-id': refId,
        class: 'koka-ref-chip',
        title: `点击跨画布跳转到 ${refId}`
      }),
      `@${refId}`
    ];
  },

  markdownTokenName: 'nodeRef',
  markdownTokenizer: {
    name: 'nodeRef',
    level: 'inline',
    start(src: string) {
      const m = src.match(REF_START_RE);
      if (!m || m.index === undefined) return -1;
      return m.index + m[0].indexOf('@');
    },
    tokenize(src: string) {
      const m = src.match(REF_HEAD_RE);
      if (!m) return undefined;
      return {
        type: 'nodeRef',
        raw: m[0],
        refId: m[1]
      };
    }
  },

  parseMarkdown(token, helpers) {
    const rawToken = token as { refId?: string; raw?: string };
    const refId = String(rawToken.refId ?? (rawToken.raw || '').replace(/^@/, ''));
    return helpers.createNode('nodeRef', { refId });
  },

  renderMarkdown(node) {
    const refId = String(node.attrs?.refId ?? '');
    return refId ? `@${refId}` : '';
  }
});

export interface SlashCommandItem {
  id:
    | 'h2'
    | 'h3'
    | 'bullet'
    | 'ordered'
    | 'task'
    | 'quote'
    | 'codeblock'
    | 'hr'
    | 'ref';
  label: string;
  desc: string;
  keywords: string[];
  shortcut: string;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  { id: 'h2', label: '二级标题', desc: '模块或小节标题', keywords: ['h2', 'heading', '标题', 'bt'], shortcut: '##' },
  { id: 'h3', label: '三级标题', desc: '细分规则小标题', keywords: ['h3', 'sub', '子标题'], shortcut: '###' },
  { id: 'bullet', label: '无序列表', desc: '要点条陈清单', keywords: ['ul', 'list', 'bullet', '列表', 'lb'], shortcut: '-' },
  { id: 'ordered', label: '有序列表', desc: '步骤或优先级顺序', keywords: ['ol', 'number', '序号', '步骤'], shortcut: '1.' },
  { id: 'task', label: '待办清单', desc: '可点击勾选的复选框', keywords: ['todo', 'task', 'check', '待办', 'db', '勾选'], shortcut: '[ ]' },
  { id: 'quote', label: '引用提示', desc: '红线说明或策划备注', keywords: ['quote', 'blockquote', '引用', '提示', 'yy'], shortcut: '>' },
  { id: 'codeblock', label: '代码块', desc: '公式、脚本或 JSON 片段', keywords: ['code', 'pre', '代码', '公式', 'dm'], shortcut: '```' },
  { id: 'hr', label: '分割线', desc: '分隔上下段落', keywords: ['hr', 'divider', 'line', '分割', 'fg'], shortcut: '---' },
  { id: 'ref', label: '插入 @引用', desc: '关联跨画布节点或表格行', keywords: ['ref', 'at', 'link', '引用', '节点'], shortcut: '@' }
];

export interface ActiveSlashQuery {
  query: string;
  matchLength: number;
}

/**
 * Detects an active `/query` at the end of `textBeforeCursor` (start of line or after whitespace).
 */
export function detectActiveSlashQuery(textBeforeCursor: string): ActiveSlashQuery | null {
  const m = textBeforeCursor.match(/(?:^|\s)\/([^\s/]{0,24})$/);
  if (!m) return null;
  const query = m[1] ?? '';
  return { query, matchLength: query.length + 1 };
}

export function filterSlashCommands(query: string): SlashCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter(
    item =>
      item.label.toLowerCase().includes(q) ||
      item.desc.toLowerCase().includes(q) ||
      item.keywords.some(k => k.toLowerCase().includes(q))
  );
}

/**
 * Normalizes Tiptap Markdown output by replacing standalone `&nbsp;` empty-paragraph markers
 * and trimming trailing blank lines for clean Git diffs.
 */
export function normalizeTiptapMarkdown(raw: string): string {
  const cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(/^(?:&nbsp;|\u00a0)+$/gm, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
  return cleaned;
}

export function createRichMarkdownExtensions(placeholder?: string): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] }
    }),
    TaskList,
    TaskItem.configure({
      nested: true
    }),
    NodeRefExtension,
    Markdown.configure({
      markedOptions: {
        gfm: true,
        breaks: false
      }
    }),
    ...(placeholder
      ? [
          Placeholder.configure({
            placeholder
          })
        ]
      : [])
  ];
}
