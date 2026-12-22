import { describe, expect, it } from 'vitest';
import {
  buildAgentExportPackage,
  escapeMermaid,
  makeUniqueFileName,
  renderMarkdownTable,
  toMermaidId
} from '../utils/markdownExporter';
import { buildMarkdownImportPlan, parseMarkdownByHeadings, parseMarkdownToNodes } from '../utils/markdownImporter';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectData } from '../types/schema';

describe('markdown export & import sync', () => {
  it('excludes images and placeholders from exported Markdown and deduplicates canvas filenames', () => {
    const project: ProjectData = {
      version: '1.6',
      name: '导出测试',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '主流程',
          nodes: [
            {
              id: 'n1',
              type: 'gameNode',
              position: { x: 0, y: 0 },
              data: {
                shortId: 'UI-01',
                title: '商店界面',
                category: 'ui',
                status: 'finalized',
                blocks: [
                  { id: 'm1', kind: 'markdown', title: '说明', content: '购买与刷新逻辑' },
                  {
                    id: 't1',
                    kind: 'table',
                    title: '按钮',
                    columns: ['名称', '说明'],
                    rows: [['刷新|重随', '消耗金币\n第二行']]
                  },
                  {
                    id: 'i1',
                    kind: 'image',
                    filename: 'secret_mockup.png',
                    src: 'data:image/png;base64,ZmFrZQ==',
                    assetPath: 'assets/secret_mockup.png',
                    description: ''
                  }
                ],
                ports: [],
                updatedAt: '2026-12-22T00:00:00.000Z'
              }
            },
            {
              id: 'p1',
              type: 'gameNode',
              position: { x: 400, y: 0 },
              data: {
                shortId: 'PTR-DATA-01',
                title: '道具表代理',
                category: 'data_table',
                status: 'draft',
                blocks: [],
                ports: [],
                portalTarget: { canvasId: 'c2', nodeId: 'n2' },
                updatedAt: '2026-12-22T00:00:00.000Z'
              }
            }
          ],
          edges: []
        },
        {
          id: 'c2',
          name: '主流程',
          nodes: [
            {
              id: 'n2',
              type: 'gameNode',
              position: { x: 0, y: 0 },
              data: {
                shortId: 'DATA-01',
                title: '道具表',
                category: 'data_table',
                status: 'finalized',
                blocks: [],
                ports: [],
                updatedAt: '2026-12-22T00:00:00.000Z'
              }
            }
          ],
          edges: []
        }
      ]
    };

    const pkg = buildAgentExportPackage(project);
    const mdFiles = Object.keys(pkg.files).filter(k => k.endsWith('.md') && k !== 'INDEX.md' && k !== 'CHANGES.md');
    expect(mdFiles).toHaveLength(2);
    expect(new Set(mdFiles).size).toBe(2);

    const firstCanvasMd = pkg.files[mdFiles[0]];
    expect(firstCanvasMd).not.toContain('secret_mockup.png');
    expect(firstCanvasMd).not.toContain('data:image/png');
    expect(firstCanvasMd).toContain('PortalTo');

    const parsed = parseMarkdownToNodes(firstCanvasMd, 'export.md');
    expect(parsed).toHaveLength(1);
    expect(parsed[0].shortId).toBe('UI-01');
    expect(parsed[0].title).toBe('商店界面');
    const tbl = parsed[0].blocks.find(b => b.kind === 'table');
    expect(tbl && tbl.kind === 'table' ? tbl.rows[0][0] : '').toBe('刷新|重随');
    expect(tbl && tbl.kind === 'table' ? tbl.rows[0][1] : '').toBe('消耗金币\n第二行');
  });

  it('splits unanchored design Markdown by ## headings and infers category, status, and red-line lock', () => {
    const raw = [
      '# 03 · 战斗系统规格（红线 · 不可私自降级）',
      '',
      '## 1. 伤害公式【已实现】',
      '`final = base * skill_mult`',
      '',
      '| 参数 | 倍率 |',
      '| --- | --- |',
      '| crit | 1.5 |',
      '',
      '## 2. 战斗 HUD 界面【开发中】',
      '展示血条与自动施法开关。',
      '',
      '## 3. 待拍板清单',
      '待确认元素亲和倍率。'
    ].join('\n');

    const parsed = parseMarkdownByHeadings(raw, '03_战斗系统规格.md');
    expect(parsed).toHaveLength(3);
    expect(parsed[0].category).toBe('mechanic');
    expect(parsed[0].status).toBe('done');
    expect(parsed[0].locked).toBe(true);
    expect(parsed[0].blocks.some(b => b.kind === 'table')).toBe(true);
    expect(parsed[1].category).toBe('ui');
    expect(parsed[1].status).toBe('in_progress');
    expect(parsed[2].category).toBe('note');
  });

  it('prioritizes heading keywords over body text and classifies 【规格 · 待实现】 as finalized', () => {
    const raw = [
      '# 03 · 战斗系统规格（红线 · 不可私自降级）',
      '',
      '## 3. 单位状态机（7 态）【已实现】',
      '英雄与敌人均受状态机约束。',
      '',
      '## 5. 技能系统（白名单）【规格 · 待实现】',
      '角色施放数据表技能。',
      '',
      '## 6. AI（4 类）【部分已实现】',
      '敌人按仇恨选择目标。',
      '',
      '## 10. 数据校验（5 规则）【规格 · 部分已实现】',
      '坏数据大声失败。'
    ].join('\n');

    const parsed = parseMarkdownByHeadings(raw, '03_战斗系统规格.md');
    expect(parsed[0].category).toBe('mechanic');
    expect(parsed[0].status).toBe('done');
    expect(parsed[1].category).toBe('mechanic');
    expect(parsed[1].status).toBe('finalized');
    expect(parsed[2].category).toBe('mechanic');
    expect(parsed[2].status).toBe('in_progress');
    expect(parsed[3].category).toBe('data_table');
  });

  it('sanitizes Windows reserved filenames, Mermaid special chars, and truncates Markdown tables cleanly', () => {
    const used = new Set<string>();
    expect(makeUniqueFileName('CON', used)).toBe('_CON.md');
    expect(makeUniqueFileName('nul', used)).toBe('_nul.md');
    expect(makeUniqueFileName('COM1.spec', used)).toBe('_COM1.spec.md');

    expect(toMermaidId('end', 'n1')).toBe('n_end');
    expect(toMermaidId('01-boss', 'n2')).toBe('n_01_boss');
    expect(toMermaidId('subgraph', 'n3')).toBe('n_subgraph');

    expect(escapeMermaid('伤害 "暴击" | HP < 30% & `buff`\n换行')).toBe(
      "伤害 '暴击' / HP ＜ 30% & 'buff' 换行"
    );

    const truncated = renderMarkdownTable(['id', 'val'], [['a', '1'], ['b', '2'], ['c', '3']], 2);
    expect(truncated).toContain('| a | 1 |');
    expect(truncated).toContain('| b | 2 |');
    expect(truncated).not.toContain('| c | 3 |');
    expect(truncated).toContain('其余 1 行');
  });

  it('parses - **Group** metadata without leaking into body, deduplicates Mermaid subgraph IDs, and keeps multi-file heading splits unique', () => {
    const project: ProjectData = {
      version: '2.9',
      name: '分组与多文件导入测试',
      updatedAt: '2026-12-23T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '战斗系统',
          nodes: [
            {
              id: 'grp_1',
              type: 'groupNode',
              position: { x: 0, y: 0 },
              style: { width: 480, height: 320 },
              data: {
                shortId: 'MECH-01', // 故意与业务节点撞名，验证 Mermaid subgraph 去重
                title: '核心分组',
                category: 'note',
                status: 'draft',
                isGroup: true,
                blocks: [],
                ports: [],
                updatedAt: '2026-12-23T00:00:00.000Z'
              }
            },
            {
              id: 'n1',
              type: 'gameNode',
              parentId: 'grp_1',
              position: { x: 20, y: 60 },
              data: {
                shortId: 'MECH-01',
                title: '连招判定',
                category: 'mechanic',
                status: 'finalized',
                blocks: [{ id: 'b1', kind: 'markdown', title: '规则', content: '三段连招' }],
                ports: [],
                updatedAt: '2026-12-23T00:00:00.000Z'
              }
            }
          ],
          edges: []
        }
      ]
    };

    const exported = buildAgentExportPackage(project);
    const canvasMd = exported.files['战斗系统.md'];
    expect(canvasMd).toContain('subgraph grp_MECH_01["核心分组"]');
    expect(canvasMd).toContain('- **Group**: 核心分组');

    // 反向解析导出的带 Group 元数据文档，正文绝不能混入 - **Group** / - **Canvas** / - **Inputs**
    const parsedBack = parseMarkdownToNodes(canvasMd, '战斗系统.md');
    expect(parsedBack).toHaveLength(1);
    expect(parsedBack[0].blocks).toHaveLength(1);
    expect(parsedBack[0].blocks[0].kind === 'markdown' ? parsedBack[0].blocks[0].content : '').toBe('三段连招');

    // 多文件无锚点同时导入：跨文件分配唯一 IMP-* ID，不互相覆盖
    useProjectStore.getState().loadProjectData(project, null);
    const plan = buildMarkdownImportPlan(
      [
        { fileName: 'doc_a.md', content: '# 文档 A\n\n## 战斗伤害公式\n暴击系数 1.5\n' },
        { fileName: 'doc_b.md', content: '# 文档 B\n\n## 技能冷却机制\n冷却时间 5 秒\n' }
      ],
      { allowHeadingSplit: true }
    );
    expect(plan.usedHeadingSplit).toBe(true);
    expect(plan.parsedNodes).toHaveLength(2);
    expect(new Set(plan.parsedNodes.map(n => n.shortId)).size).toBe(2);
  });
});
