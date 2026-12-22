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

  const getNodeSize = (node: GameNode) => {
    const styleW = typeof node.style?.width === 'number' ? node.style.width : undefined;
    const styleH = typeof node.style?.height === 'number' ? node.style.height : undefined;
    return {
      width: styleW ?? node.measured?.width ?? DEFAULT_WIDTH,
      height: styleH ?? node.measured?.height ?? DEFAULT_HEIGHT
    };
  };

  nodes.forEach(node => {
    const { width, height } = getNodeSize(node);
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
    const { width, height } = getNodeSize(node);
    return {
      ...node,
      position: {
        x: snap(pos.x - width / 2),
        y: snap(pos.y - height / 2)
      }
    };
  });
}
