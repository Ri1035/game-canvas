import { describe, expect, it } from 'vitest';
import { computeTraceSets, matchesPerspective } from '../utils/graphAnalysis';
import type { GameEdge } from '../types/schema';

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
});
