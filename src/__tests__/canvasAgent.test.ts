import { describe, expect, it } from 'vitest';
import {
  applyCanvasPatch,
  buildTaskPromptMarkdown,
  extractJsonPatch,
  findFreeNodePosition,
  lintProject,
  serializeCanvasContext
} from '../services/canvasAgent';
import { useProjectStore } from '../store/useProjectStore';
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

describe('locked red-line protection & TASK_PROMPT expansion', () => {
  it('prevents applyCanvasPatch from deleting or modifying locked red-line nodes', () => {
    useProjectStore.getState().loadProjectData({
      version: '1.7',
      name: '红线保护测试',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '主画布',
          nodes: [makeNode('n_lock', 'MECH-01', 0, 0, { locked: true })],
          edges: []
        }
      ]
    });

    const stats = applyCanvasPatch({
      delete_nodes: ['MECH-01'],
      update_nodes: [{ target: 'MECH-01', title: '被篡改' }]
    });
    expect(stats.deletedNodes).toBe(0);
    expect(stats.updatedNodes).toBe(0);
    expect(stats.skippedLocked).toBe(2);
    const remaining = useProjectStore.getState().project.canvases[0].nodes;
    expect(remaining).toHaveLength(1);
    expect(remaining[0].data.title).toBe('节点 MECH-01');
  });

  it('flags dangling @SHORT-ID refs while ignoring engine annotations, emails, and code spans', () => {
    const project: ProjectData = {
      version: '1.9',
      name: '引用校验测试',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '主画布',
          nodes: [
            makeNode('n1', 'MECH-01', 0, 0, {
              locked: true,
              blocks: [
                {
                  id: 'm1',
                  kind: 'markdown',
                  title: '规格',
                  content: [
                    '引用真实节点 @DATA-01 与失效节点 @DATA-99、@DATA-99:hp。',
                    '忽略 Godot 注解 @export @onready 和邮箱 a@example.com。',
                    '忽略行内代码 `@NOPE-01`。',
                    '```gdscript',
                    '# @FAKE-02',
                    '```'
                  ].join('\n')
                },
                {
                  id: 't1',
                  kind: 'table',
                  title: '关联',
                  columns: ['来源'],
                  rows: [['@UI-07']]
                }
              ]
            }),
            makeNode('n2', 'DATA-01', 400, 0, { category: 'data_table' })
          ],
          edges: [{ id: 'e1', source: 'n1', target: 'n2' }]
        }
      ]
    };

    const issues = lintProject(project).filter(i => i.code === 'broken_ref');
    expect(issues.map(i => i.message)).toEqual([
      '引用了不存在的短 ID：@DATA-99',
      '引用了不存在的短 ID：@UI-07'
    ]);

    const ctx = serializeCanvasContext(project, 'n1');
    expect(ctx).toContain('locked=true');
  });

  it('expands proxy targets and @ref tables into TASK_PROMPT.md while omitting images', () => {
    const project: ProjectData = {
      version: '1.7',
      name: '任务包测试',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '战斗画布',
          nodes: [
            makeNode('n_mech', 'MECH-02', 0, 0, {
              locked: true,
              blocks: [{ id: 'bm', kind: 'markdown', title: '公式', content: '参考 @DATA-05 地形倍率。' }]
            }),
            makeNode('n_ptr', 'PTR-DATA-03', 400, 0, {
              blocks: [],
              portalTarget: { canvasId: 'c2', nodeId: 'n_skills' }
            })
          ],
          edges: [{ id: 'e1', source: 'n_mech', target: 'n_ptr', label: '读技能表' }]
        },
        {
          id: 'c2',
          name: '数据画布',
          nodes: [
            makeNode('n_skills', 'DATA-03', 0, 0, {
              category: 'data_table',
              blocks: [
                { id: 't1', kind: 'table', title: 'skills.json', columns: ['id', 'mult'], rows: [['fireball', '2.0']] },
                { id: 'i1', kind: 'image', filename: 'hidden_art.png', src: '', description: '' }
              ]
            }),
            makeNode('n_terrain', 'DATA-05', 400, 0, {
              category: 'data_table',
              blocks: [
                { id: 't2', kind: 'table', title: 'terrain.json', columns: ['id', 'mod'], rows: [['high_ground', '1.15']] }
              ]
            })
          ],
          edges: []
        }
      ]
    };

    const prompt = buildTaskPromptMarkdown(project, 'n_mech');
    expect(prompt).toContain('红线规格');
    expect(prompt).toContain('PTR-DATA-03 → DATA-03');
    expect(prompt).toContain('fireball');
    expect(prompt).toContain('high_ground');
    expect(prompt).not.toContain('hidden_art.png');
  });
});
