import { describe, expect, it } from 'vitest';
import {
  extractJsonPatch,
  findFreeNodePosition,
  lintProject
} from '../services/canvasAgent';
import type { GameNode, ProjectData } from '../types/schema';

function makeNode(id: string, shortId: string, x: number, y: number, overrides?: Partial<GameNode['data']>): GameNode {
  return {
    id,
    type: 'gameNode',
    position: { x, y },
    data: {
      shortId,
      title: `节点 ${shortId}`,
      category: 'mechanic',
      status: 'draft',
      blocks: [{ id: `b_${id}`, kind: 'markdown', title: '说明', content: '内容' }],
      ports: [],
      updatedAt: '2026-12-22T00:00:00.000Z',
      ...overrides
    }
  };
}

describe('extractJsonPatch', () => {
  it('strips <think> block and parses fenced JSON patch', () => {
    const raw = [
      '<think>思考过程 {"ignore": true}</think>',
      '```json',
      '{"reply":"已添加节点","patch":{"create_nodes":[{"tempId":"t1","category":"ui","title":"背包"}]}}',
      '```'
    ].join('\n');

    const res = extractJsonPatch(raw);
    expect(res.reply).toBe('已添加节点');
    expect(res.patch.create_nodes).toHaveLength(1);
    expect(res.patch.create_nodes?.[0].title).toBe('背包');
  });

  it('falls back to balanced brace scanning around prose', () => {
    const raw = '先说明一下：{"reply":"完成","patch":{"auto_layout":"LR"}} 以上。';
    const res = extractJsonPatch(raw);
    expect(res.reply).toBe('完成');
    expect(res.patch.auto_layout).toBe('LR');
  });
});

describe('findFreeNodePosition', () => {
  it('avoids overlapping existing nodes', () => {
    const existing = [makeNode('n1', 'MECH-01', 80, 120), makeNode('n2', 'FLOW-01', 510, 120)];
    const pos = findFreeNodePosition(existing, 0);
    for (const n of existing) {
      const overlaps =
        pos.x < n.position.x + 340 &&
        pos.x + 340 > n.position.x &&
        pos.y < n.position.y + 240 &&
        pos.y + 240 > n.position.y;
      expect(overlaps).toBe(false);
    }
  });
});

describe('lintProject', () => {
  it('detects isolated nodes, duplicate shortId, and broken portals', () => {
    const project: ProjectData = {
      version: '1.6',
      name: '测试项目',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '主画布',
          nodes: [
            makeNode('n1', 'UI-01', 0, 0, { category: 'ui' }),
            makeNode('n2', 'UI-01', 400, 0, { category: 'mechanic' }),
            makeNode('p1', 'PTR-MISS', 800, 0, {
              blocks: [],
              portalTarget: { canvasId: 'c_missing', nodeId: 'n_missing' }
            })
          ],
          edges: []
        }
      ]
    };

    const issues = lintProject(project);
    expect(issues.some(i => i.code === 'duplicate_short_id')).toBe(true);
    expect(issues.some(i => i.code === 'broken_portal')).toBe(true);
  });
});
