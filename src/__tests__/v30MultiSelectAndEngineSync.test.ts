import { describe, expect, it } from 'vitest';
import { useProjectStore } from '../store/useProjectStore';
import type { GameEdge, GameNode, ProjectData } from '../types/schema';
import {
  alignSelectedNodes,
  buildCanvasClipboard,
  distributeSelectedNodes,
  pasteCanvasClipboard
} from '../utils/multiSelectUtils';
import {
  computeTableSyncDiff,
  parseJsonToTable,
  serializeTableToEngineFile
} from '../utils/tableDataCodec';

function makeNode(
  id: string,
  shortId: string,
  x: number,
  y: number,
  width = 300,
  height = 200,
  extra?: Partial<GameNode>
): GameNode {
  return {
    id,
    type: 'gameNode',
    position: { x, y },
    width,
    height,
    style: { width, height },
    data: {
      shortId,
      title: `节点 ${shortId}`,
      category: 'mechanic',
      status: 'draft',
      blocks: [{ id: `blk_${id}`, kind: 'markdown', title: '说明', content: '测试正文' }],
      ports: [{ id: `port_out_${id}`, side: 'out', label: '触发输出' }],
      updatedAt: '2026-12-23T00:00:00.000Z'
    },
    ...extra
  };
}

describe('v3.0 画布多选对齐、等距分布与跨画布复制粘贴', () => {
  it('aligns top-level and grouped nodes accurately without double-shifting children of selected groups', () => {
    const grp: GameNode = {
      id: 'grp_1',
      type: 'groupNode',
      position: { x: 100, y: 100 },
      width: 500,
      height: 360,
      style: { width: 500, height: 360 },
      data: {
        shortId: 'GRP-01',
        title: '战斗分组',
        category: 'note',
        status: 'draft',
        isGroup: true,
        blocks: [],
        ports: [],
        updatedAt: '2026-12-23T00:00:00.000Z'
      }
    };
    const childA = makeNode('c_a', 'MECH-01', 40, 60, 200, 120, { parentId: 'grp_1', expandParent: true });
    const childB = makeNode('c_b', 'MECH-02', 180, 160, 200, 120, { parentId: 'grp_1', expandParent: true });
    const freeNode = makeNode('n_free', 'MECH-03', 760, 260, 200, 120);

    // 1. 仅对齐组内两个兄弟子节点（左对齐 -> 相对父分组 X 均应对齐为 40）
    const alignedSiblings = alignSelectedNodes([grp, childA, childB, freeNode], ['c_a', 'c_b'], 'left');
    expect(alignedSiblings.find(n => n.id === 'c_a')?.position.x).toBe(40);
    expect(alignedSiblings.find(n => n.id === 'c_b')?.position.x).toBe(40);

    // 2. 同时选中父分组 grp_1、子节点 c_a 与外部节点 n_free 做顶对齐：
    // grp_1 (y=100) 与 n_free (y=260) 对齐到 y=100，c_a 相对坐标 (40, 60) 绝不能被重复修改！
    const alignedWithParent = alignSelectedNodes(
      [grp, childA, childB, freeNode],
      ['grp_1', 'c_a', 'n_free'],
      'top'
    );
    expect(alignedWithParent.find(n => n.id === 'grp_1')?.position.y).toBe(100);
    expect(alignedWithParent.find(n => n.id === 'n_free')?.position.y).toBe(100);
    expect(alignedWithParent.find(n => n.id === 'c_a')?.position).toEqual({ x: 40, y: 60 });
  });

  it('distributes >= 3 nodes evenly along horizontal and vertical axes', () => {
    const n1 = makeNode('n1', 'FLOW-01', 0, 0, 100, 80);
    const n2 = makeNode('n2', 'FLOW-02', 120, 30, 100, 80);
    const n3 = makeNode('n3', 'FLOW-03', 500, 260, 100, 80);

    // 水平总跨度 600，3 个宽 100 节点，总间隙 300 -> 每个间隙 150 -> x = 0, 250, 500
    const hDist = distributeSelectedNodes([n1, n2, n3], ['n1', 'n2', 'n3'], 'horizontal');
    expect(hDist.find(n => n.id === 'n1')?.position.x).toBe(0);
    expect(hDist.find(n => n.id === 'n2')?.position.x).toBe(250);
    expect(hDist.find(n => n.id === 'n3')?.position.x).toBe(500);

    // 垂直总跨度 340，3 个高 80 节点，总间隙 100 -> 每个间隙 50 -> y = 0, 130, 260
    const vDist = distributeSelectedNodes([n1, n2, n3], ['n1', 'n2', 'n3'], 'vertical');
    expect(vDist.find(n => n.id === 'n1')?.position.y).toBe(0);
    expect(vDist.find(n => n.id === 'n2')?.position.y).toBe(130);
    expect(vDist.find(n => n.id === 'n3')?.position.y).toBe(260);
  });

  it('copies an entire group with children, custom ports and internal edges across canvases with single-step undo', () => {
    const grp: GameNode = {
      id: 'grp_src',
      type: 'groupNode',
      position: { x: 80, y: 80 },
      style: { width: 460, height: 300 },
      data: {
        shortId: 'GRP-01',
        title: '技能循环组',
        category: 'note',
        status: 'draft',
        isGroup: true,
        blocks: [],
        ports: [],
        updatedAt: '2026-12-23T00:00:00.000Z'
      }
    };
    const c1 = makeNode('c1', 'MECH-01', 24, 56, 200, 120, { parentId: 'grp_src', expandParent: true });
    const c2 = makeNode('c2', 'MECH-02', 240, 56, 200, 120, { parentId: 'grp_src', expandParent: true });
    const edge: GameEdge = {
      id: 'e_internal',
      source: 'c1',
      target: 'c2',
      sourceHandle: 'port_out_c1',
      targetHandle: 'default-in',
      label: '连段派生'
    };

    const project: ProjectData = {
      version: '3.0',
      name: '跨画布复制测试',
      updatedAt: '2026-12-23T00:00:00.000Z',
      activeCanvasId: 'canvas_a',
      canvases: [
        { id: 'canvas_a', name: '战斗画布', nodes: [grp, c1, c2], edges: [edge] },
        { id: 'canvas_b', name: '副本画布', nodes: [], edges: [] }
      ]
    };

    // 仅选中父分组 grp_src 时，应自动闭包带上 c1、c2 与内部连线
    const payload = buildCanvasClipboard('canvas_a', [grp, c1, c2], [edge], ['grp_src']);
    expect(payload).not.toBeNull();
    expect(payload!.nodes).toHaveLength(3);
    expect(payload!.edges).toHaveLength(1);

    const pasted = pasteCanvasClipboard(project, 'canvas_b', payload!, { anchorFlowPos: { x: 160, y: 160 } });
    expect(pasted).not.toBeNull();
    expect(pasted!.nodes).toHaveLength(3);
    expect(pasted!.edges).toHaveLength(1);

    const newGrp = pasted!.nodes.find(n => n.type === 'groupNode')!;
    const newChildren = pasted!.nodes.filter(n => n.type === 'gameNode');
    expect(newGrp.data.shortId).toBe('GRP-02');
    expect(newGrp.position).toEqual({ x: 160, y: 160 });
    expect(newChildren.every(ch => ch.parentId === newGrp.id)).toBe(true);
    expect(new Set(newChildren.map(ch => ch.data.shortId))).toEqual(new Set(['MECH-03', 'MECH-04']));
    // 具名端口 handle ID 必须同步重映射到新节点端口 ID
    const newSrcNode = newChildren.find(ch => ch.id === pasted!.edges[0].source)!;
    expect(pasted!.edges[0].sourceHandle).toBe(newSrcNode.data.ports[0].id);

    // 验证 Store 批量删除保护红线锁 & 单步撤销
    useProjectStore.getState().loadProjectData(project, null);
    useProjectStore.getState().batchSetNodesLock(['c1'], true);
    const delStats = useProjectStore.getState().deleteNodesBatch(['c1', 'c2'], true);
    expect(delStats).toEqual({ deleted: 1, skippedLocked: 1 });
    expect(useProjectStore.getState().project.canvases[0].nodes.some(n => n.id === 'c1')).toBe(true);
    expect(useProjectStore.getState().project.canvases[0].nodes.some(n => n.id === 'c2')).toBe(false);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.canvases[0].nodes.some(n => n.id === 'c2')).toBe(true);
  });
});

describe('v3.0 游戏引擎数据表双形态编解码与行/字段级 Diff', () => {
  it('roundtrips both array_of_objects and key_value_object JSON shapes losslessly', () => {
    const kvRaw = JSON.stringify({ max_fps: 60, friendly_fire: false, palette: ['#111', '#fff'] }, null, 2);
    const parsedKv = parseJsonToTable(kvRaw, 'visuals');
    expect(parsedKv.jsonShape).toBe('key_value_object');
    expect(parsedKv.rows).toHaveLength(3);

    const serializedKv = serializeTableToEngineFile(
      { columns: parsedKv.columns, rows: parsedKv.rows, columnTypes: parsedKv.columnTypes },
      'json',
      parsedKv.jsonShape
    );
    expect(JSON.parse(serializedKv)).toEqual({
      max_fps: 60,
      friendly_fire: false,
      palette: ['#111', '#fff']
    });

    const arrRaw = JSON.stringify([
      { id: 'slash', dmg: 40, tags: ['melee'] },
      { id: 'fireball', dmg: 75, tags: ['magic', 'aoe'] }
    ]);
    const parsedArr = parseJsonToTable(arrRaw, 'skills');
    expect(parsedArr.jsonShape).toBe('array_of_objects');
    const serializedArr = serializeTableToEngineFile(
      { columns: parsedArr.columns, rows: parsedArr.rows, columnTypes: parsedArr.columnTypes },
      'json',
      parsedArr.jsonShape
    );
    expect(JSON.parse(serializedArr)).toEqual([
      { id: 'slash', dmg: 40, tags: ['melee'] },
      { id: 'fireball', dmg: 75, tags: ['magic', 'aoe'] }
    ]);
  });

  it('computes primary-key-aligned row and field diffs across reordered rows and column changes', () => {
    const before = {
      columns: ['id', 'dmg', 'legacy'],
      rows: [
        ['slash', '40', 'old'],
        ['bolt', '25', 'old']
      ]
    };
    const after = {
      columns: ['id', 'dmg', 'cooldown'],
      rows: [
        ['fireball', '80', '6'],
        ['slash', '55', '2']
      ]
    };

    const diff = computeTableSyncDiff(before, after);
    expect(diff.identical).toBe(false);
    expect(diff.keyBased).toBe(true);
    expect(diff.addedColumns).toEqual(['cooldown']);
    expect(diff.removedColumns).toEqual(['legacy']);
    expect(diff.addedRows.map(r => r.key)).toEqual(['fireball']);
    expect(diff.removedRows.map(r => r.key)).toEqual(['bolt']);
    expect(diff.modifiedRows).toEqual([
      {
        key: 'slash',
        changes: [{ column: 'dmg', before: '40', after: '55' }]
      }
    ]);
  });
});
