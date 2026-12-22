import { describe, expect, it } from 'vitest';
import { parseTsvText } from '../components/TableModal';
import { lintProject } from '../services/projectLinter';
import { createStarterProject } from '../templates/starterTemplates';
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

  it('ships the default showcase project with zero lint issues and allows switching to blank or deleting', () => {
    const showcase = createStarterProject('showcase');
    expect(showcase.canvases).toHaveLength(3);
    expect(lintProject(showcase)).toEqual([]);

    const store = useProjectStore.getState();
    store.loadProjectData(showcase);
    store.resetFromTemplate('blank');
    expect(useProjectStore.getState().project.canvases).toHaveLength(1);
    expect(useProjectStore.getState().project.canvases[0].nodes).toHaveLength(0);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.canvases).toHaveLength(3);
    useProjectStore.getState().deleteCanvas('c_lore');
    expect(useProjectStore.getState().project.canvases).toHaveLength(2);
  });
});
