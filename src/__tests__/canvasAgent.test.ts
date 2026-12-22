import { describe, expect, it } from 'vitest';
import {
  applyCanvasPatch,
  buildTaskPromptMarkdown,
  buildTaskPromptPackage,
  estimatePromptTokens,
  extractJsonPatch,
  findFreeNodePosition,
  lintProject,
  sanitizePatch,
  serializeCanvasContext
} from '../services/canvasAgent';
import { buildAgentExportPackage } from '../utils/markdownExporter';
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
    expect(prompt).toContain('Budget');
  });
});

describe('v2.5 row-level ref lint, table primary key hygiene & delta TASK_PROMPT', () => {
  it('validates @SHORT-ID:rowKey against target and portal tables without false positives', () => {
    const project: ProjectData = {
      version: '2.5',
      name: '行级引用测试',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '战斗画布',
          nodes: [
            makeNode('n_mech', 'MECH-01', 0, 0, {
              blocks: [
                {
                  id: 'bm',
                  kind: 'markdown',
                  title: '技能调用',
                  content:
                    '合法行键 @DATA-03:fireball 与代理合法键 @PTR-DATA-03:heal_wave；无效行键 @DATA-03:meteor、@PTR-DATA-03:ghost_skill；缺失节点 @DATA-99:hp。'
                }
              ]
            }),
            makeNode('n_ptr', 'PTR-DATA-03', 360, 0, {
              blocks: [],
              portalTarget: { canvasId: 'c2', nodeId: 'n_skills' }
            })
          ],
          edges: [{ id: 'e1', source: 'n_mech', target: 'n_ptr' }]
        },
        {
          id: 'c2',
          name: '数据画布',
          nodes: [
            makeNode('n_skills', 'DATA-03', 0, 0, {
              category: 'data_table',
              blocks: [
                {
                  id: 't1',
                  kind: 'table',
                  title: 'skills.json',
                  columns: ['id', '名称'],
                  rows: [
                    ['fireball', '火球术'],
                    ['heal_wave', '治疗波']
                  ]
                }
              ]
            })
          ],
          edges: []
        }
      ]
    };

    const issues = lintProject(project);
    const brokenRowRefs = issues.filter(i => i.code === 'broken_row_ref').map(i => i.message);
    const brokenRefs = issues.filter(i => i.code === 'broken_ref').map(i => i.message);

    expect(brokenRowRefs).toEqual([
      '引用了不存在的表格行键：@DATA-03:meteor',
      '引用了不存在的表格行键：@PTR-DATA-03:ghost_skill'
    ]);
    expect(brokenRefs).toEqual(['引用了不存在的短 ID：@DATA-99']);
  });

  it('detects duplicate and missing table primary keys while ignoring completely blank rows', () => {
    const project: ProjectData = {
      version: '2.5',
      name: '主键体检测试',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '数据画布',
          nodes: [
            makeNode('n_data', 'DATA-01', 0, 0, {
              category: 'data_table',
              blocks: [
                {
                  id: 't_dup',
                  kind: 'table',
                  title: 'items.json',
                  columns: ['id', '名称', '价格'],
                  rows: [
                    ['potion_hp', '红药', '50'],
                    ['potion_hp', '大红药', '120'],
                    ['', '无主键道具', '80'],
                    ['', '', '']
                  ]
                }
              ]
            })
          ],
          edges: []
        }
      ]
    };

    const issues = lintProject(project);
    expect(issues.filter(i => i.code === 'duplicate_table_key')).toHaveLength(1);
    expect(issues.find(i => i.code === 'duplicate_table_key')?.message).toContain('potion_hp');
    expect(issues.filter(i => i.code === 'empty_table_key')).toHaveLength(1);
    expect(issues.find(i => i.code === 'empty_table_key')?.message).toContain('1 行缺少第 1 列主键');
  });

  it('estimates chars, lines, and mixed CJK/ASCII tokens accurately', () => {
    expect(estimatePromptTokens('')).toEqual({ chars: 0, lines: 0, estimatedTokens: 0 });
    const mixed = estimatePromptTokens('伤害公式\nfinal = base * 1.25');
    expect(mixed.chars).toBe('伤害公式\nfinal = base * 1.25'.length);
    expect(mixed.lines).toBe(2);
    expect(mixed.estimatedTokens).toBeGreaterThanOrEqual(8);
    expect(mixed.estimatedTokens).toBeLessThanOrEqual(14);
  });

  it('generates delta TASK_PROMPT.md from lastExportSnapshot with added, modified, removed nodes and @ref expansion', () => {
    const baseProject: ProjectData = {
      version: '2.5',
      name: '增量施工包测试',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '主画布',
          nodes: [
            makeNode('n1', 'MECH-01', 0, 0, {
              blocks: [{ id: 'b1', kind: 'markdown', title: '规则', content: '初版规则' }]
            }),
            makeNode('n2', 'DATA-01', 380, 0, {
              category: 'data_table',
              blocks: [
                { id: 't1', kind: 'table', title: 'skills.json', columns: ['id', 'dmg'], rows: [['slash', '40']] },
                { id: 'i1', kind: 'image', filename: 'secret_ref.png', src: '', description: '' }
              ]
            }),
            makeNode('n3', 'NOTE-01', 760, 0, {
              category: 'note',
              blocks: [{ id: 'b3', kind: 'markdown', title: '草稿', content: '待删' }]
            })
          ],
          edges: [{ id: 'e1', source: 'n1', target: 'n2' }]
        }
      ]
    };

    // Without baseline -> falls back cleanly
    const noBase = buildTaskPromptPackage(baseProject, null, { mode: 'delta' });
    expect(noBase.hasBaseline).toBe(false);
    expect(noBase.markdown).toContain('尚未执行过「导出 MD」建立基线快照');

    // Capture export snapshot baseline
    const exported = buildAgentExportPackage(baseProject);
    const synced: ProjectData = { ...baseProject, lastExportSnapshot: exported.newSnapshot };

    // Unchanged delta -> explicit empty delta notice
    const unchanged = buildTaskPromptPackage(synced, null, { mode: 'delta' });
    expect(unchanged.hasBaseline).toBe(true);
    expect(unchanged.changedCount).toBe(0);
    expect(unchanged.markdown).toContain('未检测到节点新增、修改或删除');

    // Modify MECH-01 (referencing @DATA-01), add FLOW-01, delete NOTE-01
    const mutated: ProjectData = {
      ...synced,
      canvases: [
        {
          ...synced.canvases[0],
          nodes: [
            makeNode('n1', 'MECH-01', 0, 0, {
              blocks: [{ id: 'b1', kind: 'markdown', title: '规则', content: '二版规则，调用 @DATA-01:slash' }]
            }),
            synced.canvases[0].nodes[1],
            makeNode('n4', 'FLOW-01', 760, 0, { category: 'flow' })
          ]
        }
      ]
    };

    const deltaPkg = buildTaskPromptPackage(mutated, null, { mode: 'delta' });
    expect(deltaPkg.hasBaseline).toBe(true);
    expect(deltaPkg.changedCount).toBe(2);
    expect(deltaPkg.removedCount).toBe(1);
    expect(deltaPkg.markdown).toContain('[MECH-01] 节点 MECH-01 (修改)');
    expect(deltaPkg.markdown).toContain('[FLOW-01] 节点 FLOW-01 (新增)');
    expect(deltaPkg.markdown).toContain('[删除] `NOTE-01`');
    expect(deltaPkg.markdown).toContain('slash');
    expect(deltaPkg.markdown).not.toContain('secret_ref.png');
    expect(deltaPkg.stats.chars).toBe(deltaPkg.markdown.length);
    expect(deltaPkg.stats.estimatedTokens).toBeGreaterThan(20);
  });
});

describe('sanitizePatch & group-safe applyCanvasPatch', () => {
  it('sanitizes malformed patch payloads, non-finite coordinates and non-string cells', () => {
    const cleaned = sanitizePatch({
      create_nodes: [
        {
          tempId: 't1',
          title: '测试节点',
          position: { x: Number.NaN, y: 10 },
          blocks: [
            { kind: 'table', title: '参数', columns: ['id', 123], rows: [[1, null, { nested: true }]] },
            { kind: 'image', src: 'data:evil' }
          ]
        },
        'not-an-object'
      ],
      update_nodes: 'not-an-array',
      create_edges: [{ source: 'A', target: '' }, { source: 'A', target: 'B', label: 42 }],
      auto_layout: 'INVALID'
    });

    expect(cleaned.create_nodes).toHaveLength(1);
    expect(cleaned.create_nodes?.[0].position).toBeUndefined();
    expect(cleaned.create_nodes?.[0].blocks).toHaveLength(1);
    expect(cleaned.create_nodes?.[0].blocks?.[0].rows?.[0]).toEqual(['1', '', '{"nested":true}']);
    expect(cleaned.update_nodes).toBeUndefined();
    expect(cleaned.create_edges).toEqual([{ source: 'A', target: 'B', label: '42', templateId: undefined }]);
    expect(cleaned.auto_layout).toBeUndefined();
  });

  it('protects group nodes on delete/update/edge creation and clears deleted selection', () => {
    const groupNode: GameNode = {
      id: 'grp_1',
      type: 'groupNode',
      position: { x: 100, y: 100 },
      style: { width: 500, height: 320 },
      data: {
        shortId: 'GRP-01',
        title: '旧分组',
        category: 'note',
        status: 'draft',
        isGroup: true,
        groupColor: 'indigo',
        blocks: [],
        ports: [],
        updatedAt: '2026-12-23T00:00:00.000Z'
      }
    };
    const childNode: GameNode = {
      ...makeNode('child_1', 'MECH-01', 40, 60),
      parentId: 'grp_1',
      expandParent: true
    };
    const otherNode = makeNode('other_1', 'UI-01', 700, 100, { category: 'ui' });

    useProjectStore.getState().loadProjectData(
      {
        version: '2.9',
        name: '补丁分组安全测试',
        updatedAt: '2026-12-23T00:00:00.000Z',
        activeCanvasId: 'c1',
        canvases: [{ id: 'c1', name: '主画布', nodes: [groupNode, childNode, otherNode], edges: [] }]
      },
      null
    );
    useProjectStore.getState().setSelectedNodeId('other_1');

    // 1. Update group (only title allowed) + attempt illegal edge to group
    const stats1 = applyCanvasPatch({
      update_nodes: [{ target: 'GRP-01', title: '核心战斗组', category: 'mechanic' }],
      create_edges: [
        { source: 'GRP-01', target: 'UI-01', label: '非法分组连线' },
        { source: 'MECH-01', target: 'UI-01', label: '合法连线' }
      ]
    });
    expect(stats1.updatedNodes).toBe(1);
    expect(stats1.createdEdges).toBe(1);
    const afterUpdate = useProjectStore.getState().project.canvases[0];
    const updatedGrp = afterUpdate.nodes.find(n => n.id === 'grp_1');
    expect(updatedGrp?.data.title).toBe('核心战斗组');
    expect(updatedGrp?.data.isGroup).toBe(true);
    expect(updatedGrp?.data.blocks).toHaveLength(0);
    expect(afterUpdate.edges).toHaveLength(1);

    // 2. Delete group + selected node -> child keeps absolute coords (140, 160), selection cleared
    const stats2 = applyCanvasPatch({ delete_nodes: ['GRP-01', 'UI-01'] });
    expect(stats2.deletedNodes).toBe(2);
    const afterDelete = useProjectStore.getState().project.canvases[0];
    const survivingChild = afterDelete.nodes.find(n => n.id === 'child_1');
    expect(survivingChild?.parentId).toBeUndefined();
    expect(survivingChild?.position).toEqual({ x: 140, y: 160 });
    expect(useProjectStore.getState().selectedNodeId).toBeNull();
  });
});
