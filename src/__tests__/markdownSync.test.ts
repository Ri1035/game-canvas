import { describe, expect, it } from 'vitest';
import { buildAgentExportPackage } from '../utils/markdownExporter';
import { parseMarkdownToNodes } from '../utils/markdownImporter';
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
});
