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

  it('heals invalid activeCanvasId, ungroups on React Flow remove, blocks group portals/edges, and unwraps nested portals', () => {
    const store = useProjectStore.getState();
    store.loadProjectData({
      version: '2.9',
      name: '阶段三不变量测试',
      updatedAt: '2026-12-23T00:00:00.000Z',
      activeCanvasId: 'non_existent_canvas',
      canvases: [
        { id: 'c1', name: '主画布', nodes: [], edges: [] },
        { id: 'c2', name: '次画布', nodes: [], edges: [] }
      ]
    });
    expect(useProjectStore.getState().project.activeCanvasId).toBe('c1');

    const grp = useProjectStore.getState().addGroupNode({ x: 100, y: 80 }, '系统分组');
    const child = useProjectStore.getState().addNodeFromTemplate('tpl_flow', { x: 150, y: 160 });
    expect(useProjectStore.getState().assignNodeToGroup(child.id, grp.id)).toBe(true);

    // 禁止对分组框创建连线或代理
    useProjectStore.getState().onConnect({
      source: grp.id,
      target: child.id,
      sourceHandle: 'default-out',
      targetHandle: 'default-in'
    });
    expect(useProjectStore.getState().project.canvases[0].edges).toHaveLength(0);
    expect(useProjectStore.getState().createPortalNode('c1', grp.id, 'c2')).toBeNull();

    // 对代理节点再创建代理时自动穿透到真实源节点，不套娃
    const portal = useProjectStore.getState().createPortalNode('c1', child.id, 'c2');
    expect(portal?.data.portalTarget).toEqual({ canvasId: 'c1', nodeId: child.id });
    expect(useProjectStore.getState().createPortalNode('c2', portal!.id, 'c1')).toBeNull();

    // 切回 c1，经 React Flow onNodesChange 移除分组框时子节点应还原绝对坐标而非留下无效 parentId
    useProjectStore.getState().setActiveCanvas('c1');
    useProjectStore.getState().onNodesChange([{ id: grp.id, type: 'remove' }]);
    const surviving = useProjectStore.getState().project.canvases[0].nodes.find(n => n.id === child.id);
    expect(surviving).toBeTruthy();
    expect(surviving?.parentId).toBeUndefined();
    expect(surviving?.position).toEqual({ x: 150, y: 160 });

    // 空名重命名画布忽略，合法重命名支持撤销
    useProjectStore.getState().renameCanvas('c1', '   ');
    expect(useProjectStore.getState().project.canvases[0].name).toBe('主画布');
    useProjectStore.getState().renameCanvas('c1', '新主画布');
    expect(useProjectStore.getState().project.canvases[0].name).toBe('新主画布');
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.canvases[0].name).toBe('主画布');
  });
});
