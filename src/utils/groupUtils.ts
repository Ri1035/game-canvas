import type { GameNode } from '../types/schema';

export interface GroupColorPreset {
  id: string;
  label: string;
  color: string;
}

export const GROUP_COLOR_PRESETS: GroupColorPreset[] = [
  { id: 'indigo', label: '靛蓝', color: '#6366f1' },
  { id: 'emerald', label: '翠绿', color: '#10b981' },
  { id: 'cyan', label: '青蓝', color: '#06b6d4' },
  { id: 'amber', label: '琥珀', color: '#f59e0b' },
  { id: 'rose', label: '绯红', color: '#f43f5e' },
  { id: 'purple', label: '绛紫', color: '#a855f7' }
];

export const GROUP_HEADER_HEIGHT = 44;
export const GROUP_PADDING_X = 28;
export const GROUP_PADDING_BOTTOM = 28;
export const DEFAULT_GROUP_WIDTH = 520;
export const DEFAULT_GROUP_HEIGHT = 340;
const DEFAULT_NODE_WIDTH = 320;
const DEFAULT_NODE_HEIGHT = 220;

export function isGroupNode(node: GameNode | null | undefined): boolean {
  if (!node) return false;
  return node.type === 'groupNode' || Boolean(node.data?.isGroup);
}

export function getNodeDimensions(node: GameNode): { width: number; height: number } {
  const styleW = typeof node.style?.width === 'number' ? node.style.width : undefined;
  const styleH = typeof node.style?.height === 'number' ? node.style.height : undefined;
  const isGroup = isGroupNode(node);
  return {
    width: styleW ?? node.width ?? node.measured?.width ?? (isGroup ? DEFAULT_GROUP_WIDTH : DEFAULT_NODE_WIDTH),
    height: styleH ?? node.height ?? node.measured?.height ?? (isGroup ? DEFAULT_GROUP_HEIGHT : DEFAULT_NODE_HEIGHT)
  };
}

/**
 * Computes canvas-space absolute position by walking parentId chain (cycle-safe).
 */
export function getNodeAbsolutePosition(
  node: GameNode,
  nodeMap: Map<string, GameNode>
): { x: number; y: number } {
  let x = node.position.x;
  let y = node.position.y;
  const visited = new Set<string>([node.id]);
  let currentParentId = node.parentId;
  while (currentParentId && !visited.has(currentParentId)) {
    visited.add(currentParentId);
    const parent = nodeMap.get(currentParentId);
    if (!parent) break;
    x += parent.position.x;
    y += parent.position.y;
    currentParentId = parent.parentId;
  }
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * Ensures React Flow v12 sub-flow invariant: every parent group node precedes its children
 * in the nodes array, preserving relative sibling order wherever possible.
 */
export function sortNodesParentsFirst(nodes: GameNode[]): GameNode[] {
  if (nodes.length <= 1) return nodes;
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const depthCache = new Map<string, number>();

  const getDepth = (node: GameNode): number => {
    const cached = depthCache.get(node.id);
    if (cached !== undefined) return cached;
    let depth = 0;
    const seen = new Set<string>([node.id]);
    let pid = node.parentId;
    while (pid && !seen.has(pid)) {
      seen.add(pid);
      const p = nodeMap.get(pid);
      if (!p) break;
      depth += 1;
      pid = p.parentId;
    }
    depthCache.set(node.id, depth);
    return depth;
  };

  return nodes
    .map((node, index) => ({
      node,
      index,
      isGroup: isGroupNode(node) ? 0 : 1,
      depth: getDepth(node)
    }))
    .sort((a, b) => {
      if (a.depth !== b.depth) return a.depth - b.depth;
      if (a.isGroup !== b.isGroup) return a.isGroup - b.isGroup;
      return a.index - b.index;
    })
    .map(item => item.node);
}

/**
 * Assigns a regular node to a target group (or removes it from its current group when targetGroupId is null),
 * losslessly converting between canvas absolute coordinates and parent-relative coordinates.
 */
export function assignNodeToGroup(
  nodes: GameNode[],
  nodeId: string,
  targetGroupId: string | null
): GameNode[] {
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const targetNode = nodeMap.get(nodeId);
  if (!targetNode || isGroupNode(targetNode)) return nodes;

  if ((targetNode.parentId ?? null) === targetGroupId) {
    return sortNodesParentsFirst(nodes);
  }

  const nodeAbs = getNodeAbsolutePosition(targetNode, nodeMap);

  // Detach from current group -> restore absolute coordinates
  if (!targetGroupId) {
    const nextNodes = nodes.map(n => {
      if (n.id !== nodeId) return n;
      const copy: GameNode = {
        ...n,
        position: nodeAbs
      };
      delete copy.parentId;
      delete copy.extent;
      delete copy.expandParent;
      return copy;
    });
    return sortNodesParentsFirst(nextNodes);
  }

  const targetGroup = nodeMap.get(targetGroupId);
  if (!targetGroup || !isGroupNode(targetGroup) || targetGroup.id === nodeId) {
    return nodes;
  }

  const groupAbs = getNodeAbsolutePosition(targetGroup, nodeMap);
  const groupDim = getNodeDimensions(targetGroup);
  const nodeDim = getNodeDimensions(targetNode);

  // Ensure group bounds comfortably contain the newly attached node without shifting existing siblings
  let relX = Math.round(nodeAbs.x - groupAbs.x);
  let relY = Math.round(nodeAbs.y - groupAbs.y);
  let shiftGroupX = 0;
  let shiftGroupY = 0;

  if (relX < GROUP_PADDING_X) {
    shiftGroupX = relX - GROUP_PADDING_X;
    relX = GROUP_PADDING_X;
  }
  if (relY < GROUP_HEADER_HEIGHT + 12) {
    shiftGroupY = relY - (GROUP_HEADER_HEIGHT + 12);
    relY = GROUP_HEADER_HEIGHT + 12;
  }

  const neededW = Math.max(groupDim.width - shiftGroupX, relX + nodeDim.width + GROUP_PADDING_X);
  const neededH = Math.max(groupDim.height - shiftGroupY, relY + nodeDim.height + GROUP_PADDING_BOTTOM);

  const nextNodes = nodes.map(n => {
    if (n.id === targetGroup.id) {
      const nextWidth = Math.round(neededW);
      const nextHeight = Math.round(neededH);
      return {
        ...n,
        position: {
          x: Math.round(n.position.x + shiftGroupX),
          y: Math.round(n.position.y + shiftGroupY)
        },
        style: { ...(n.style ?? {}), width: nextWidth, height: nextHeight },
        width: nextWidth,
        height: nextHeight
      };
    }
    if (n.parentId === targetGroup.id && n.id !== nodeId && (shiftGroupX !== 0 || shiftGroupY !== 0)) {
      return {
        ...n,
        position: {
          x: Math.round(n.position.x - shiftGroupX),
          y: Math.round(n.position.y - shiftGroupY)
        }
      };
    }
    if (n.id === nodeId) {
      const nextNode: GameNode = {
        ...n,
        parentId: targetGroup.id,
        expandParent: true,
        position: { x: relX, y: relY }
      };
      delete nextNode.extent;
      return nextNode;
    }
    return n;
  });

  return sortNodesParentsFirst(nextNodes);
}

/**
 * Finds the best-matching group container whose bounds contain the dragged node's center point.
 * Allows effortless drag-in to group and drag-out to ungroup.
 */
export function findContainingGroup(nodes: GameNode[], draggedNodeId: string): GameNode | null {
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const node = nodeMap.get(draggedNodeId);
  if (!node || isGroupNode(node)) return null;

  const abs = getNodeAbsolutePosition(node, nodeMap);
  const dim = getNodeDimensions(node);
  const cx = abs.x + dim.width / 2;
  const cy = abs.y + dim.height / 2;

  const groups = nodes.filter(isGroupNode);
  let bestMatch: { group: GameNode; area: number } | null = null;

  for (const g of groups) {
    const gAbs = getNodeAbsolutePosition(g, nodeMap);
    const gDim = getNodeDimensions(g);
    const inside =
      cx >= gAbs.x &&
      cx <= gAbs.x + gDim.width &&
      cy >= gAbs.y &&
      cy <= gAbs.y + gDim.height;
    if (inside) {
      const area = gDim.width * gDim.height;
      if (!bestMatch || area < bestMatch.area) {
        bestMatch = { group: g, area };
      }
    }
  }

  return bestMatch?.group ?? null;
}

/**
 * Removes a group container while preserving every child node at its exact canvas absolute coordinates.
 */
export function ungroupAndRemoveGroup(nodes: GameNode[], groupId: string): GameNode[] {
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const nextNodes = nodes
    .filter(n => n.id !== groupId)
    .map(n => {
      if (n.parentId !== groupId) return n;
      const abs = getNodeAbsolutePosition(n, nodeMap);
      const copy: GameNode = { ...n, position: abs };
      delete copy.parentId;
      delete copy.extent;
      delete copy.expandParent;
      return copy;
    });
  return sortNodesParentsFirst(nextNodes);
}

/**
 * Resizes and repositions a group container to tightly wrap all of its child nodes with uniform padding.
 */
export function fitGroupBoundsToChildren(nodes: GameNode[], groupId: string): GameNode[] {
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const group = nodeMap.get(groupId);
  if (!group || !isGroupNode(group)) return nodes;

  const children = nodes.filter(n => n.parentId === groupId);
  if (children.length === 0) return nodes;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const child of children) {
    const abs = getNodeAbsolutePosition(child, nodeMap);
    const dim = getNodeDimensions(child);
    minX = Math.min(minX, abs.x);
    minY = Math.min(minY, abs.y);
    maxX = Math.max(maxX, abs.x + dim.width);
    maxY = Math.max(maxY, abs.y + dim.height);
  }

  const nextGroupX = Math.round(minX - GROUP_PADDING_X);
  const nextGroupY = Math.round(minY - GROUP_HEADER_HEIGHT - 16);
  const nextWidth = Math.max(280, Math.round(maxX - minX + GROUP_PADDING_X * 2));
  const nextHeight = Math.max(200, Math.round(maxY - minY + GROUP_HEADER_HEIGHT + 16 + GROUP_PADDING_BOTTOM));

  const nextNodes = nodes.map(n => {
    if (n.id === groupId) {
      return {
        ...n,
        position: { x: nextGroupX, y: nextGroupY },
        style: { ...(n.style ?? {}), width: nextWidth, height: nextHeight },
        width: nextWidth,
        height: nextHeight
      };
    }
    if (n.parentId === groupId) {
      const abs = getNodeAbsolutePosition(n, nodeMap);
      return {
        ...n,
        position: {
          x: Math.round(abs.x - nextGroupX),
          y: Math.round(abs.y - nextGroupY)
        }
      };
    }
    return n;
  });

  return sortNodesParentsFirst(nextNodes);
}
