import {
  NODE_TYPE_META,
  type ContentBlock,
  type CustomPort,
  type GameEdge,
  type GameNode,
  type NodeCategory,
  type ProjectData
} from '../types/schema';
import { deepClone } from './clone';
import {
  getNodeAbsolutePosition,
  getNodeDimensions,
  isGroupNode,
  sortNodesParentsFirst
} from './groupUtils';

const uid = () => Math.random().toString(36).slice(2, 9);

export const KOKA_CLIPBOARD_MARKER = '<!-- koka-canvas-clipboard-v3 -->';

export type NodeAlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
export type NodeDistributeAxis = 'horizontal' | 'vertical';

export interface CanvasClipboardPayload {
  marker: typeof KOKA_CLIPBOARD_MARKER;
  sourceCanvasId: string;
  copiedAt: number;
  nodes: GameNode[];
  edges: GameEdge[];
}

interface MovableUnit {
  node: GameNode;
  absX: number;
  absY: number;
  parentAbsX: number;
  parentAbsY: number;
  width: number;
  height: number;
}

/**
 * 提取顶层可独立移动的选中节点：若某子节点的父分组也在选中集中，则由父分组整体带动，避免父子双重偏移。
 */
export function getTopLevelMovableUnits(nodes: GameNode[], selectedIds: Set<string>): MovableUnit[] {
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const units: MovableUnit[] = [];

  for (const node of nodes) {
    if (!selectedIds.has(node.id)) continue;
    let ancestorId = node.parentId;
    let hasSelectedAncestor = false;
    const seen = new Set<string>([node.id]);
    while (ancestorId && !seen.has(ancestorId)) {
      seen.add(ancestorId);
      if (selectedIds.has(ancestorId)) {
        hasSelectedAncestor = true;
        break;
      }
      ancestorId = nodeMap.get(ancestorId)?.parentId;
    }
    if (hasSelectedAncestor) continue;

    const abs = getNodeAbsolutePosition(node, nodeMap);
    const parent = node.parentId ? nodeMap.get(node.parentId) : undefined;
    const parentAbs = parent ? getNodeAbsolutePosition(parent, nodeMap) : { x: 0, y: 0 };
    const dim = getNodeDimensions(node);
    units.push({
      node,
      absX: abs.x,
      absY: abs.y,
      parentAbsX: parentAbs.x,
      parentAbsY: parentAbs.y,
      width: dim.width,
      height: dim.height
    });
  }

  return units;
}

/**
 * 对选中节点执行 6 向对齐，自动兼容分组内相对坐标与画布绝对坐标。
 */
export function alignSelectedNodes(
  nodes: GameNode[],
  selectedIds: string[],
  mode: NodeAlignMode
): GameNode[] {
  const idSet = new Set(selectedIds);
  const units = getTopLevelMovableUnits(nodes, idSet);
  if (units.length < 2) return nodes;

  const minX = Math.min(...units.map(u => u.absX));
  const maxX = Math.max(...units.map(u => u.absX + u.width));
  const minY = Math.min(...units.map(u => u.absY));
  const maxY = Math.max(...units.map(u => u.absY + u.height));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  const nextPosById = new Map<string, { x: number; y: number }>();
  for (const u of units) {
    let targetAbsX = u.absX;
    let targetAbsY = u.absY;
    switch (mode) {
      case 'left':
        targetAbsX = minX;
        break;
      case 'centerX':
        targetAbsX = midX - u.width / 2;
        break;
      case 'right':
        targetAbsX = maxX - u.width;
        break;
      case 'top':
        targetAbsY = minY;
        break;
      case 'centerY':
        targetAbsY = midY - u.height / 2;
        break;
      case 'bottom':
        targetAbsY = maxY - u.height;
        break;
    }
    nextPosById.set(u.node.id, {
      x: Math.round(targetAbsX - u.parentAbsX),
      y: Math.round(targetAbsY - u.parentAbsY)
    });
  }

  const updated = nodes.map(n => {
    const pos = nextPosById.get(n.id);
    return pos ? { ...n, position: pos } : n;
  });
  return sortNodesParentsFirst(updated);
}

/**
 * 对 ≥ 3 个顶层选中节点执行水平或垂直等距分布（空间充足时按等间距，紧凑重叠时按中心等距）。
 */
export function distributeSelectedNodes(
  nodes: GameNode[],
  selectedIds: string[],
  axis: NodeDistributeAxis
): GameNode[] {
  const idSet = new Set(selectedIds);
  const units = getTopLevelMovableUnits(nodes, idSet);
  if (units.length < 3) return nodes;

  const sorted = [...units].sort((a, b) =>
    axis === 'horizontal'
      ? a.absX - b.absX || a.absY - b.absY
      : a.absY - b.absY || a.absX - b.absX
  );

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const nextPosById = new Map<string, { x: number; y: number }>();

  if (axis === 'horizontal') {
    const totalSpan = last.absX + last.width - first.absX;
    const sumWidth = sorted.reduce((acc, u) => acc + u.width, 0);
    if (totalSpan >= sumWidth) {
      const gap = (totalSpan - sumWidth) / (sorted.length - 1);
      let cursor = first.absX;
      for (const u of sorted) {
        nextPosById.set(u.node.id, {
          x: Math.round(cursor - u.parentAbsX),
          y: u.node.position.y
        });
        cursor += u.width + gap;
      }
    } else {
      const firstCenter = first.absX + first.width / 2;
      const lastCenter = last.absX + last.width / 2;
      const step = (lastCenter - firstCenter) / (sorted.length - 1);
      sorted.forEach((u, idx) => {
        const targetAbsX = firstCenter + step * idx - u.width / 2;
        nextPosById.set(u.node.id, {
          x: Math.round(targetAbsX - u.parentAbsX),
          y: u.node.position.y
        });
      });
    }
  } else {
    const totalSpan = last.absY + last.height - first.absY;
    const sumHeight = sorted.reduce((acc, u) => acc + u.height, 0);
    if (totalSpan >= sumHeight) {
      const gap = (totalSpan - sumHeight) / (sorted.length - 1);
      let cursor = first.absY;
      for (const u of sorted) {
        nextPosById.set(u.node.id, {
          x: u.node.position.x,
          y: Math.round(cursor - u.parentAbsY)
        });
        cursor += u.height + gap;
      }
    } else {
      const firstCenter = first.absY + first.height / 2;
      const lastCenter = last.absY + last.height / 2;
      const step = (lastCenter - firstCenter) / (sorted.length - 1);
      sorted.forEach((u, idx) => {
        const targetAbsY = firstCenter + step * idx - u.height / 2;
        nextPosById.set(u.node.id, {
          x: u.node.position.x,
          y: Math.round(targetAbsY - u.parentAbsY)
        });
      });
    }
  }

  const updated = nodes.map(n => {
    const pos = nextPosById.get(n.id);
    return pos ? { ...n, position: pos } : n;
  });
  return sortNodesParentsFirst(updated);
}

/**
 * 构建画布节点/分组剪贴板数据包：
 * - 若选中分组框，自动打包其内部全部成员子节点；
 * - 若某子节点的父分组未被一并选中，自动转为画布绝对坐标并解绑原父分组 ID；
 * - 自动保留选中节点集合内部的全部连线。
 */
export function buildCanvasClipboard(
  sourceCanvasId: string,
  nodes: GameNode[],
  edges: GameEdge[],
  selectedIds: string[]
): CanvasClipboardPayload | null {
  if (!selectedIds.length) return null;
  const includeIds = new Set(selectedIds);

  // 分组闭包：选中分组框时自动带上组内所有成员
  for (const n of nodes) {
    if (n.parentId && includeIds.has(n.parentId)) {
      includeIds.add(n.id);
    }
  }

  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const copiedNodes: GameNode[] = [];

  for (const n of nodes) {
    if (!includeIds.has(n.id)) continue;
    const copy = deepClone(n);
    copy.selected = false;
    if (copy.parentId && !includeIds.has(copy.parentId)) {
      copy.position = getNodeAbsolutePosition(n, nodeMap);
      delete copy.parentId;
      delete copy.extent;
      delete copy.expandParent;
    }
    copiedNodes.push(copy);
  }

  if (copiedNodes.length === 0) return null;

  const copiedEdges = edges
    .filter(e => includeIds.has(e.source) && includeIds.has(e.target))
    .map(e => {
      const ce = deepClone(e);
      ce.selected = false;
      return ce;
    });

  return {
    marker: KOKA_CLIPBOARD_MARKER,
    sourceCanvasId,
    copiedAt: Date.now(),
    nodes: sortNodesParentsFirst(copiedNodes),
    edges: copiedEdges
  };
}

function allocateNextCategoryId(usedShortIds: Set<string>, category: NodeCategory): string {
  const prefix = NODE_TYPE_META[category]?.prefix ?? 'NOTE';
  let maxNum = 0;
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  usedShortIds.forEach(sid => {
    const m = sid.match(re);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  });
  let nextNum = maxNum + 1;
  let candidate = `${prefix}-${String(nextNum).padStart(2, '0')}`;
  while (usedShortIds.has(candidate)) {
    nextNum += 1;
    candidate = `${prefix}-${String(nextNum).padStart(2, '0')}`;
  }
  usedShortIds.add(candidate);
  return candidate;
}

function allocateNextGroupId(usedShortIds: Set<string>): string {
  let maxNum = 0;
  usedShortIds.forEach(sid => {
    const m = sid.match(/^GRP-(\d+)$/);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  });
  let nextNum = maxNum + 1;
  let candidate = `GRP-${String(nextNum).padStart(2, '0')}`;
  while (usedShortIds.has(candidate)) {
    nextNum += 1;
    candidate = `GRP-${String(nextNum).padStart(2, '0')}`;
  }
  usedShortIds.add(candidate);
  return candidate;
}

function allocateUniquePortalId(usedShortIds: Set<string>, baseShortId: string): string {
  const clean = baseShortId.startsWith('PTR-') ? baseShortId : `PTR-${baseShortId}`;
  if (!usedShortIds.has(clean)) {
    usedShortIds.add(clean);
    return clean;
  }
  let idx = 2;
  let candidate = `${clean}-${idx}`;
  while (usedShortIds.has(candidate)) {
    idx += 1;
    candidate = `${clean}-${idx}`;
  }
  usedShortIds.add(candidate);
  return candidate;
}

/**
 * 将剪贴板节点/分组粘贴至指定画布（支持同画布阶梯偏移粘贴、右键锚点定位粘贴与跨画布粘贴）。
 */
export function pasteCanvasClipboard(
  project: ProjectData,
  targetCanvasId: string,
  payload: CanvasClipboardPayload,
  options?: { anchorFlowPos?: { x: number; y: number }; stepCount?: number }
): { nodes: GameNode[]; edges: GameEdge[]; createdIds: string[] } | null {
  const targetCanvas = project.canvases.find(c => c.id === targetCanvasId);
  if (!targetCanvas || !payload.nodes.length) return null;

  const usedShortIds = new Set<string>();
  project.canvases.forEach(c => c.nodes.forEach(n => usedShortIds.add(n.data.shortId)));

  const topNodes = payload.nodes.filter(n => !n.parentId);
  const minTopX = topNodes.length ? Math.min(...topNodes.map(n => n.position.x)) : 0;
  const minTopY = topNodes.length ? Math.min(...topNodes.map(n => n.position.y)) : 0;

  const step = Math.max(1, options?.stepCount ?? 1);
  const dx = options?.anchorFlowPos
    ? Math.round((options.anchorFlowPos.x - minTopX) / 16) * 16
    : step * 32;
  const dy = options?.anchorFlowPos
    ? Math.round((options.anchorFlowPos.y - minTopY) / 16) * 16
    : step * 32;

  const idMap = new Map<string, string>();
  const portIdMap = new Map<string, string>();
  const now = new Date().toISOString();

  const sortedPayloadNodes = sortNodesParentsFirst(payload.nodes);
  const pastedNodes: GameNode[] = [];

  for (const orig of sortedPayloadNodes) {
    // 跨画布代理节点若被粘回它指向的源画布自身，跳过自环代理
    if (orig.data.portalTarget && orig.data.portalTarget.canvasId === targetCanvasId) {
      continue;
    }

    const isGrp = isGroupNode(orig);
    const newId = isGrp ? `grp_${uid()}` : orig.data.portalTarget ? `n_portal_${uid()}` : `n_${uid()}`;
    idMap.set(orig.id, newId);

    const newShortId = isGrp
      ? allocateNextGroupId(usedShortIds)
      : orig.data.portalTarget
        ? allocateUniquePortalId(usedShortIds, orig.data.shortId)
        : allocateNextCategoryId(usedShortIds, orig.data.category);

    const newBlocks: ContentBlock[] = (orig.data.blocks ?? []).map(b => ({
      ...deepClone(b),
      id: `blk_${uid()}`
    }));

    const newPorts: CustomPort[] = (orig.data.ports ?? []).map(p => {
      const nextPid = `p_${uid()}`;
      portIdMap.set(p.id, nextPid);
      return { ...p, id: nextPid };
    });

    const mappedParentId = orig.parentId ? idMap.get(orig.parentId) : undefined;
    const isTopLevel = !mappedParentId;

    const nextNode: GameNode = {
      ...deepClone(orig),
      id: newId,
      selected: true,
      position: isTopLevel
        ? { x: Math.round(orig.position.x + dx), y: Math.round(orig.position.y + dy) }
        : { x: orig.position.x, y: orig.position.y },
      data: {
        ...deepClone(orig.data),
        shortId: newShortId,
        blocks: newBlocks,
        ports: newPorts,
        updatedAt: now
      }
    };

    if (mappedParentId) {
      nextNode.parentId = mappedParentId;
      nextNode.expandParent = true;
    } else {
      delete nextNode.parentId;
      delete nextNode.expandParent;
      delete nextNode.extent;
    }

    pastedNodes.push(nextNode);
  }

  if (pastedNodes.length === 0) return null;

  const pastedEdges: GameEdge[] = [];
  for (const edge of payload.edges) {
    const newSrc = idMap.get(edge.source);
    const newDst = idMap.get(edge.target);
    if (!newSrc || !newDst || newSrc === newDst) continue;
    const mappedSrcHandle =
      edge.sourceHandle && portIdMap.has(edge.sourceHandle)
        ? portIdMap.get(edge.sourceHandle)
        : edge.sourceHandle;
    const mappedDstHandle =
      edge.targetHandle && portIdMap.has(edge.targetHandle)
        ? portIdMap.get(edge.targetHandle)
        : edge.targetHandle;
    pastedEdges.push({
      ...deepClone(edge),
      id: `e_${uid()}`,
      source: newSrc,
      target: newDst,
      sourceHandle: mappedSrcHandle,
      targetHandle: mappedDstHandle,
      selected: false
    });
  }

  const deselectedExisting = targetCanvas.nodes.map(n => (n.selected ? { ...n, selected: false } : n));
  const deselectedEdges = targetCanvas.edges.map(e => (e.selected ? { ...e, selected: false } : e));

  return {
    nodes: sortNodesParentsFirst([...deselectedExisting, ...pastedNodes]),
    edges: [...deselectedEdges, ...pastedEdges],
    createdIds: pastedNodes.map(n => n.id)
  };
}
