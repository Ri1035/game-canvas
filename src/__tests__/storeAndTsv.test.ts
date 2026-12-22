import { describe, expect, it } from 'vitest';
import { parseTsvText } from '../components/TableModal';
import { useProjectStore } from '../store/useProjectStore';

describe('parseTsvText', () => {
  it('preserves leading and trailing empty cells across CRLF lines', () => {
    const rows = parseTsvText('\t角色\t\r\n1\t骑士\t\r\n');
    expect(rows).toEqual([
      ['', '角色', ''],
      ['1', '骑士', '']
    ]);
  });

  it('returns empty array for empty input', () => {
    expect(parseTsvText('')).toEqual([]);
    expect(parseTsvText('\r\n')).toEqual([]);
  });
});

describe('useProjectStore safety invariants', () => {
  it('blocks self-loop edges and clears stale selection on undo', () => {
    const store = useProjectStore.getState();
    store.loadProjectData({
      version: '1.8',
      name: 'store 测试',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [{ id: 'c1', name: '主画布', nodes: [], edges: [] }]
    });

    const created = useProjectStore.getState().addNodeFromTemplate('tpl_flow', { x: 0, y: 0 });
    expect(useProjectStore.getState().selectedNodeId).toBe(created.id);

    useProjectStore.getState().onConnect({
      source: created.id,
      target: created.id,
      sourceHandle: 'default-out',
      targetHandle: 'default-in'
    });
    expect(useProjectStore.getState().project.canvases[0].edges).toHaveLength(0);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.canvases[0].nodes).toHaveLength(0);
    expect(useProjectStore.getState().selectedNodeId).toBeNull();
  });
});
