import { describe, expect, it } from 'vitest';
import {
  buildRefOptions,
  detectActiveRefQuery,
  filterRefOptions,
  replaceRefTokenAtCursor,
  serializeTableToCsv
} from '../utils/refOptions';
import { useProjectStore } from '../store/useProjectStore';
import { createStarterProject } from '../templates/starterTemplates';

describe('refOptions & CSV & block ordering', () => {
  it('detects @query anywhere before cursor while ignoring email addresses', () => {
    expect(detectActiveRefQuery('参考 @DA', 6)).toEqual({ start: 3, end: 6, query: 'DA' });
    expect(detectActiveRefQuery('联系 foo@bar.com 不触发', 12)).toBeNull();
    expect(detectActiveRefQuery('前缀 @DATA-03:hp 后缀', 14)).toEqual({
      start: 3,
      end: 14,
      query: 'DATA-03:hp'
    });
    expect(detectActiveRefQuery('@', 1)).toEqual({ start: 0, end: 1, query: '' });
  });

  it('replaces @token cleanly at cursor preserving surrounding text', () => {
    const res = replaceRefTokenAtCursor('参见 @DA 了解数值', 3, 6, '@DATA-03');
    expect(res).toEqual({ nextText: '参见 @DATA-03 了解数值', nextCursor: 11 });
  });

  it('builds and filters cross-canvas node & table-row reference options', () => {
    const project = createStarterProject('showcase');
    const options = buildRefOptions(project);
    expect(options.some(o => o.token === '@FLOW-01')).toBe(true);
    const filtered = filterRefOptions(options, 'DATA-');
    expect(filtered.length).toBeGreaterThan(0);
  });

  it('serializes CSV with RFC-4180 escaping for commas, quotes, and newlines', () => {
    const csv = serializeTableToCsv(['名称', '说明'], [['火球术', '伤害, "高"\n灼烧']]);
    expect(csv).toBe('名称,说明\n火球术,"伤害, ""高""\n灼烧"');
  });

  it('moves and duplicates content blocks atomically with single-step undo', () => {
    const store = useProjectStore.getState();
    store.loadProjectData(createStarterProject('showcase'));
    const active = useProjectStore.getState().project.canvases[0];
    const targetNode = active.nodes.find(n => n.data.blocks.length >= 2)!;
    const firstId = targetNode.data.blocks[0].id;
    const secondId = targetNode.data.blocks[1].id;

    useProjectStore.getState().moveBlock(targetNode.id, firstId, 'down');
    let after = useProjectStore.getState().project.canvases[0].nodes.find(n => n.id === targetNode.id)!;
    expect(after.data.blocks[0].id).toBe(secondId);
    expect(after.data.blocks[1].id).toBe(firstId);

    useProjectStore.getState().undo();
    after = useProjectStore.getState().project.canvases[0].nodes.find(n => n.id === targetNode.id)!;
    expect(after.data.blocks[0].id).toBe(firstId);

    const prevLen = after.data.blocks.length;
    useProjectStore.getState().duplicateBlock(targetNode.id, firstId);
    after = useProjectStore.getState().project.canvases[0].nodes.find(n => n.id === targetNode.id)!;
    expect(after.data.blocks.length).toBe(prevLen + 1);

    useProjectStore.getState().undo();
    after = useProjectStore.getState().project.canvases[0].nodes.find(n => n.id === targetNode.id)!;
    expect(after.data.blocks.length).toBe(prevLen);
  });
});
