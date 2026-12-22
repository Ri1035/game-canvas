import dagre from '@dagrejs/dagre';
import type { GameEdge, GameNode } from '../types/schema';

const DEFAULT_WIDTH = 320;
const DEFAULT_HEIGHT = 240;
const GRID_STEP = 16;

function snap(value: number): number {
  return Math.round(value / GRID_STEP) * GRID_STEP;
}

export function getLayoutedNodes(
  nodes: GameNode[],
  edges: GameEdge[],
  direction: 'LR' | 'TB' = 'LR'
): GameNode[] {
  if (nodes.length === 0) return nodes;

  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    ranksep: direction === 'LR' ? 110 : 90,
    nodesep: direction === 'LR' ? 56 : 72,
    marginx: 48,
    marginy: 48
  });

  nodes.forEach(node => {
    const width = node.measured?.width ?? DEFAULT_WIDTH;
    const height = node.measured?.height ?? DEFAULT_HEIGHT;
    graph.setNode(node.id, { width, height });
  });

  edges.forEach(edge => {
    if (graph.hasNode(edge.source) && graph.hasNode(edge.target)) {
      graph.setEdge(edge.source, edge.target);
    }
  });

  dagre.layout(graph);

  return nodes.map(node => {
    const pos = graph.node(node.id);
    if (!pos) return node;
    const width = node.measured?.width ?? DEFAULT_WIDTH;
    const height = node.measured?.height ?? DEFAULT_HEIGHT;
    return {
      ...node,
      position: {
        x: snap(pos.x - width / 2),
        y: snap(pos.y - height / 2)
      }
    };
  });
}
