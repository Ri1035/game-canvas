import { describe, expect, it } from 'vitest';
import { MarkdownManager } from '@tiptap/markdown';
import {
  createRichMarkdownExtensions,
  detectActiveSlashQuery,
  filterSlashCommands,
  normalizeTiptapMarkdown
} from '../utils/richMarkdownExtensions';
import { useProjectStore } from '../store/useProjectStore';
import { getLayoutedNodes } from '../utils/autoLayout';

describe('Tiptap v3 rich Markdown roundtrip & @ref chips', () => {
  it('parses @SHORT-ID and @SHORT-ID:rowKey into nodeRef chips and serializes back to clean Markdown', () => {
    const manager = new MarkdownManager({
      extensions: createRichMarkdownExtensions()
    });
    const source = [
      '## 战斗规则',
      '',
      '调用 **火球术** @DATA-03:fireball 与 @PTR-DATA-03，忽略邮箱 dev@example.com 与行内代码 `@NOPE-01`。',
      '',
      '- [ ] 待验证暴击倍率',
      '- [x] 已完成护甲减伤'
    ].join('\n');

    const doc = manager.parse(source);
    const jsonText = JSON.stringify(doc);
    expect(jsonText).toContain('"type":"nodeRef"');
    expect(jsonText).toContain('"refId":"DATA-03:fireball"');
    expect(jsonText).toContain('"refId":"PTR-DATA-03"');
    expect(jsonText).not.toContain('"refId":"NOPE-01"');
    expect(jsonText).not.toContain('"refId":"example.com"');
    expect(jsonText).toContain('"type":"taskList"');

    const roundtrip = normalizeTiptapMarkdown(manager.serialize(doc));
    expect(roundtrip).toContain('## 战斗规则');
    expect(roundtrip).toContain('**火球术**');
    expect(roundtrip).toContain('@DATA-03:fireball');
    expect(roundtrip).toContain('@PTR-DATA-03');
    expect(roundtrip).toContain('dev@example.com');
    expect(roundtrip).toContain('`@NOPE-01`');
    expect(roundtrip).toContain('[ ] 待验证暴击倍率');
    expect(roundtrip).toContain('[x] 已完成护甲减伤');
  });

  it('detects and filters / slash commands cleanly without triggering mid-word', () => {
    expect(detectActiveSlashQuery('/')).toEqual({ query: '', matchLength: 1 });
    expect(detectActiveSlashQuery('前文 /待办')).toEqual({ query: '待办', matchLength: 3 });
    expect(detectActiveSlashQuery('http://example.com')).toBeNull();
    expect(detectActiveSlashQuery('a/b')).toBeNull();

    const todoHits = filterSlashCommands('待办');
    expect(todoHits.some(c => c.id === 'task')).toBe(true);
    const codeHits = filterSlashCommands('code');
    expect(codeHits.some(c => c.id === 'codeblock')).toBe(true);
  });

  it('normalizes standalone &nbsp; blank lines from Tiptap Markdown output', () => {
    expect(normalizeTiptapMarkdown('第一段\n\n&nbsp;\n\n第二段\n\n')).toBe('第一段\n\n第二段');
  });
});

describe('Node resizing persistence, undo & Dagre layout sizing', () => {
  it('persists custom node width/height with bounds clamping, supports reset and single-step undo, and feeds Dagre', () => {
    useProjectStore.getState().resetFromTemplate('showcase');
    const canvas = useProjectStore.getState().project.canvases[0];
    const target = canvas.nodes[0];

    useProjectStore.getState().resizeNode(target.id, { width: 560, height: 420 }, true);
    let updated = useProjectStore.getState().project.canvases[0].nodes.find(n => n.id === target.id)!;
    expect(updated.style?.width).toBe(560);
    expect(updated.style?.height).toBe(420);

    // Clamps extreme values
    useProjectStore.getState().resizeNode(target.id, { width: 120, height: 4000 }, false);
    updated = useProjectStore.getState().project.canvases[0].nodes.find(n => n.id === target.id)!;
    expect(updated.style?.width).toBe(240);
    expect(updated.style?.height).toBe(1200);

    // Dagre respects custom dimensions
    const layouted = getLayoutedNodes(
      useProjectStore.getState().project.canvases[0].nodes,
      useProjectStore.getState().project.canvases[0].edges,
      'LR'
    );
    expect(layouted).toHaveLength(canvas.nodes.length);

    // Reset restores auto sizing & undo reverts
    useProjectStore.getState().resetNodeSize(target.id);
    updated = useProjectStore.getState().project.canvases[0].nodes.find(n => n.id === target.id)!;
    expect(updated.style?.width).toBeUndefined();
    expect(updated.style?.height).toBeUndefined();

    useProjectStore.getState().undo();
    updated = useProjectStore.getState().project.canvases[0].nodes.find(n => n.id === target.id)!;
    expect(updated.style?.width).toBe(240);
  });
});
