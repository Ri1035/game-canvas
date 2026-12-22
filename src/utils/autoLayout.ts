import dagre from '@dagrejs/dagre';
import type { GameEdge, GameNode } from '../types/schema';
import {
  getNodeDimensions,
  GROUP_HEADER_HEIGHT,
  GROUP_PADDING_BOTTOM,
  GROUP_PADDING_X,
  isGroupNode,
  sortNodesParentsFirst
} from './groupUtils';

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

  const regularNodes = nodes.filter(n => !isGroupNode(n));
  const groupNodes = nodes.filter(isGroupNode);
  if (regularNodes.length === 0) return sortNodesParentsFirst(nodes);

  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    ranksep: direction === 'LR' ? 110 : 90,
    nodesep: direction === 'LR' ? 56 : 72,
    marginx: 48,
    marginy: 48
  });

  regularNodes.forEach(node => {
    const { width, height } = getNodeDimensions(node);
    graph.setNode(node.id, { width, height });
  });

  edges.forEach(edge => {
    if (graph.hasNode(edge.source) && graph.hasNode(edge.target)) {
      graph.setEdge(edge.source, edge.target);
    }
  });

  dagre.layout(graph);

  const absPositions = new Map<string, { x: number; y: number }>();
  let globalMaxX = 48;

  regularNodes.forEach(node => {
    const pos = graph.node(node.id);
    if (!pos) return;
    const { width, height } = getNodeDimensions(node);
    const x = snap(pos.x - width / 2);
    const y = snap(pos.y - height / 2);
    absPositions.set(node.id, { x, y });
    globalMaxX = Math.max(globalMaxX, x + width);
  });

  // Fit each group around its layouted children, or place empty groups cleanly to the right
  const groupBounds = new Map<string, { x: number; y: number; width: number; height: number }>();
  let emptyOffsetY = 48;

  groupNodes.forEach(group => {
    const children = regularNodes.filter(n => n.parentId === group.id);
    if (children.length === 0) {
      const dim = getNodeDimensions(group);
      const gx = snap(globalMaxX + 96);
      const gy = snap(emptyOffsetY);
      emptyOffsetY += dim.height + 48;
      groupBounds.set(group.id, { x: gx, y: gy, width: dim.width, height: dim.height });
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    children.forEach(child => {
      const p = absPositions.get(child.id) ?? child.position;
      const d = getNodeDimensions(child);
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + d.width);
      maxY = Math.max(maxY, p.y + d.height);
    });

    const gx = snap(minX - GROUP_PADDING_X);
    const gy = snap(minY - GROUP_HEADER_HEIGHT - 16);
    const gw = Math.max(280, Math.round(maxX - minX + GROUP_PADDING_X * 2));
    const gh = Math.max(200, Math.round(maxY - minY + GROUP_HEADER_HEIGHT + 16 + GROUP_PADDING_BOTTOM));
    groupBounds.set(group.id, { x: gx, y: gy, width: gw, height: gh });
  });

  const laidOut = nodes.map(node => {
    if (isGroupNode(node)) {
      const b = groupBounds.get(node.id);
      if (!b) return node;
      return {
        ...node,
        position: { x: b.x, y: b.y },
        style: { ...(node.style ?? {}), width: b.width, height: b.height },
        width: b.width,
        height: b.height
      };
    }

    const abs = absPositions.get(node.id);
    if (!abs) return node;
    if (node.parentId && groupBounds.has(node.parentId)) {
      const parentBox = groupBounds.get(node.parentId)!;
      return {
        ...node,
        position: {
          x: Math.round(abs.x - parentBox.x),
          y: Math.round(abs.y - parentBox.y)
        }
      };
    }
    return {
      ...node,
      position: abs
    };
  });

  return sortNodesParentsFirst(laidOut);
}
