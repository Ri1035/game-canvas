import type { GameEdge, NodeCategory, ProjectData } from '../types/schema';

export type PerspectiveFilter = 'all' | 'flow' | 'ui' | 'data';

export const PERSPECTIVE_OPTIONS: { key: PerspectiveFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'flow', label: '流程视角' },
  { key: 'ui', label: 'UI 视角' },
  { key: 'data', label: '数值视角' }
];

export function matchesPerspective(category: NodeCategory, perspective: PerspectiveFilter): boolean {
  if (perspective === 'all') return true;
  if (perspective === 'flow') return category === 'flow' || category === 'quest' || category === 'level' || category === 'lore';
  if (perspective === 'ui') return category === 'ui' || category === 'vfx_audio';
  return category === 'data_table' || category === 'mechanic' || category === 'character';
}

export interface TraceResult {
  rootId: string;
  upstreamNodes: Set<string>;
  downstreamNodes: Set<string>;
  highlightedEdges: Set<string>;
}

/**
 * Computes full upstream ancestor and downstream descendant node/edge sets via BFS.
 */
export function computeTraceSets(edges: GameEdge[], rootId: string): TraceResult {
  const upstreamNodes = new Set<string>();
  const downstreamNodes = new Set<string>();
  const highlightedEdges = new Set<string>();

  const upQueue: string[] = [rootId];
  const upVisited = new Set<string>([rootId]);
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!;
    for (const edge of edges) {
      if (edge.target === cur) {
        highlightedEdges.add(edge.id);
        if (!upVisited.has(edge.source)) {
          upVisited.add(edge.source);
          upstreamNodes.add(edge.source);
          upQueue.push(edge.source);
        }
      }
    }
  }

  const downQueue: string[] = [rootId];
  const downVisited = new Set<string>([rootId]);
  while (downQueue.length > 0) {
    const cur = downQueue.shift()!;
    for (const edge of edges) {
      if (edge.source === cur) {
        highlightedEdges.add(edge.id);
        if (!downVisited.has(edge.target)) {
          downVisited.add(edge.target);
          downstreamNodes.add(edge.target);
          downQueue.push(edge.target);
        }
      }
    }
  }

  return { rootId, upstreamNodes, downstreamNodes, highlightedEdges };
}

export interface PortalBackLink {
  canvasId: string;
  canvasName: string;
  nodeId: string;
  shortId: string;
}

/**
 * Finds all cross-canvas proxy portal nodes pointing to a given source node.
 */
export function findReferencingPortals(
  project: ProjectData,
  sourceCanvasId: string,
  sourceNodeId: string
): PortalBackLink[] {
  const results: PortalBackLink[] = [];
  for (const canvas of project.canvases) {
    for (const node of canvas.nodes) {
      if (
        node.data.portalTarget &&
        node.data.portalTarget.canvasId === sourceCanvasId &&
        node.data.portalTarget.nodeId === sourceNodeId
      ) {
        results.push({
          canvasId: canvas.id,
          canvasName: canvas.name,
          nodeId: node.id,
          shortId: node.data.shortId
        });
      }
    }
  }
  return results;
}
