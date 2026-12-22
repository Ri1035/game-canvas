import { describe, expect, it } from 'vitest';
import { computeTraceSets, findReferencingPortals, matchesPerspective } from '../utils/graphAnalysis';
import type { GameEdge, ProjectData } from '../types/schema';

describe('graphAnalysis', () => {
  it('filters node categories accurately by perspective', () => {
    expect(matchesPerspective('ui', 'ui')).toBe(true);
    expect(matchesPerspective('mechanic', 'ui')).toBe(false);
    expect(matchesPerspective('data_table', 'data')).toBe(true);
    expect(matchesPerspective('flow', 'flow')).toBe(true);
    expect(matchesPerspective('lore', 'all')).toBe(true);
  });

  it('computes BFS upstream and downstream trace sets including cycles', () => {
    const edges = [
      { id: 'e1', source: 'a', target: 'b' },
      { id: 'e2', source: 'b', target: 'c' },
      { id: 'e3', source: 'c', target: 'd' },
      { id: 'e4', source: 'd', target: 'b' },
      { id: 'e5', source: 'x', target: 'y' }
    ] as GameEdge[];

    const trace = computeTraceSets(edges, 'c');
    expect([...trace.upstreamNodes].sort()).toEqual(['a', 'b', 'd']);
    expect([...trace.downstreamNodes].sort()).toEqual(['b', 'd']);
    expect(trace.highlightedEdges.has('e1')).toBe(true);
    expect(trace.highlightedEdges.has('e2')).toBe(true);
    expect(trace.highlightedEdges.has('e3')).toBe(true);
    expect(trace.highlightedEdges.has('e4')).toBe(true);
    expect(trace.highlightedEdges.has('e5')).toBe(false);
  });

  it('finds all cross-canvas proxy portals referencing a source node', () => {
    const project: ProjectData = {
      version: '2.0',
      name: '反向代理测试',
      updatedAt: '2026-12-22T00:00:00.000Z',
      activeCanvasId: 'c1',
      canvases: [
        {
          id: 'c1',
          name: '数据表',
          nodes: [
            {
              id: 'src',
              type: 'gameNode',
              position: { x: 0, y: 0 },
              data: { shortId: 'DATA-01', title: '技能表', category: 'data_table', status: 'done', blocks: [], ports: [], updatedAt: '' }
            }
          ],
          edges: []
        },
        {
          id: 'c2',
          name: '战斗系统',
          nodes: [
            {
              id: 'p1',
              type: 'gameNode',
              position: { x: 0, y: 0 },
              data: {
                shortId: 'PTR-DATA-01',
                title: '代理1',
                category: 'data_table',
                status: 'draft',
                blocks: [],
                ports: [],
                portalTarget: { canvasId: 'c1', nodeId: 'src' },
                updatedAt: ''
              }
            }
          ],
          edges: []
        },
        {
          id: 'c3',
          name: 'UI 界面',
          nodes: [
            {
              id: 'p2',
              type: 'gameNode',
              position: { x: 0, y: 0 },
              data: {
                shortId: 'PTR-DATA-01-UI',
                title: '代理2',
                category: 'data_table',
                status: 'draft',
                blocks: [],
                ports: [],
                portalTarget: { canvasId: 'c1', nodeId: 'src' },
                updatedAt: ''
              }
            }
          ],
          edges: []
        }
      ]
    };

    const backLinks = findReferencingPortals(project, 'c1', 'src');
    expect(backLinks).toEqual([
      { canvasId: 'c2', canvasName: '战斗系统', nodeId: 'p1', shortId: 'PTR-DATA-01' },
      { canvasId: 'c3', canvasName: 'UI 界面', nodeId: 'p2', shortId: 'PTR-DATA-01-UI' }
    ]);
    expect(findReferencingPortals(project, 'c1', 'missing')).toEqual([]);
  });
});
