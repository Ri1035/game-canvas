import type { CSSProperties } from 'react';
import { create } from 'zustand';
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange
} from '@xyflow/react';
import {
  EDGE_TEMPLATES,
  NODE_TYPE_META,
  type ContentBlock,
  type CustomNodeTemplate,
  type CustomPort,
  type DevStatus,
  type GameEdge,
  type GameNode,
  type NodeCategory,
  type ProjectData
} from '../types/schema';
import { createStarterProject, NODE_TEMPLATES, type ProjectTemplateId } from '../templates/starterTemplates';
import { getLayoutedNodes } from '../utils/autoLayout';
import {
  assignNodeToGroup as assignNodeToGroupUtil,
  DEFAULT_GROUP_HEIGHT,
  DEFAULT_GROUP_WIDTH,
  fitGroupBoundsToChildren,
  getNodeAbsolutePosition,
  getNodeDimensions,
  GROUP_COLOR_PRESETS,
  GROUP_HEADER_HEIGHT,
  GROUP_PADDING_BOTTOM,
  GROUP_PADDING_X,
  isGroupNode,
  sortNodesParentsFirst,
  ungroupAndRemoveGroup
} from '../utils/groupUtils';
import {
  alignSelectedNodes,
  distributeSelectedNodes,
  pasteCanvasClipboard,
  type CanvasClipboardPayload,
  type NodeAlignMode,
  type NodeDistributeAxis
} from '../utils/multiSelectUtils';
import { buildCustomTemplateFromNode } from '../services/templateStore';
import { deepClone } from '../utils/clone';
import { fsAdapter } from '../adapters/fsAdapter';

const uid = () => Math.random().toString(36).slice(2, 9);

function nextShortId(project: ProjectData, category: NodeCategory): string {
  const prefix = NODE_TYPE_META[category].prefix;
  let maxNum = 0;
  project.canvases.forEach(c => {
    c.nodes.forEach(n => {
      const m = n.data.shortId.match(new RegExp(`^${prefix}-(\\d+)$`));
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
  });
  return `${prefix}-${String(maxNum + 1).padStart(2, '0')}`;
}

function nextGroupShortId(project: ProjectData): string {
  let maxNum = 0;
  project.canvases.forEach(c => {
    c.nodes.forEach(n => {
      const m = n.data.shortId.match(/^GRP-(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
  });
  return `GRP-${String(maxNum + 1).padStart(2, '0')}`;
}

function buildDefaultEdge(connection: Connection, templateId?: string): GameEdge {
  const tpl = (templateId && EDGE_TEMPLATES.find(t => t.id === templateId)) || EDGE_TEMPLATES[0];
  return {
    ...connection,
    id: `e_${uid()}`,
    label: tpl.label,
    style: { stroke: tpl.color, strokeDasharray: tpl.dashed ? '5 5' : undefined },
    data: { templateId: tpl.id, dashed: Boolean(tpl.dashed), color: tpl.color }
  } as GameEdge;
}

export interface ConnectOrigin {
  nodeId: string;
  handleId?: string | null;
  handleType: 'source' | 'target';
}

interface ProjectStore {
  project: ProjectData;
  projectDir: string | null;
  theme: 'dark' | 'light';
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  past: ProjectData[];
  future: ProjectData[];
  dirty: boolean;
  customTemplates: CustomNodeTemplate[];

  setTheme: (theme: 'dark' | 'light') => void;
  setProjectDir: (dir: string | null) => void;
  loadProjectData: (data: ProjectData, dir?: string | null) => void;
  resetFromTemplate: (tpl: ProjectTemplateId) => void;
  setProjectName: (name: string) => void;
  markSaved: () => void;
  setCustomTemplates: (templates: CustomNodeTemplate[]) => void;
  saveNodeAsTemplate: (nodeId: string, name: string) => Promise<CustomNodeTemplate | null>;
  deleteCustomTemplate: (templateId: string) => Promise<void>;
  addNodeFromCustomTemplate: (templateId: string, position?: { x: number; y: number }) => GameNode | null;

  // Undo / Redo (single-step atomic snapshots)
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;

  // Canvas pages (left sidebar tree)
  setActiveCanvas: (canvasId: string) => void;
  addCanvas: (name?: string) => void;
  renameCanvas: (canvasId: string, name: string) => void;
  deleteCanvas: (canvasId: string) => void;

  // Selection
  setSelectedNodeId: (id: string | null) => void;
  setSelectedEdgeId: (id: string | null) => void;

  // React Flow handlers
  onNodesChange: (changes: NodeChange<GameNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<GameEdge>[]) => void;
  onConnect: (connection: Connection) => void;

  // Node CRUD & layout
  addNodeFromTemplate: (templateId: string, position?: { x: number; y: number }) => GameNode;
  addNodeAndConnect: (
    templateId: string,
    position: { x: number; y: number },
    origin: ConnectOrigin
  ) => GameNode;
  addNodeWithBlock: (
    category: NodeCategory,
    title: string,
    block: ContentBlock,
    position?: { x: number; y: number }
  ) => GameNode;
  updateNodeMeta: (
    nodeId: string,
    patch: Partial<{ title: string; category: NodeCategory; status: DevStatus; shortId: string; locked: boolean; groupColor: string }>
  ) => void;
  updateNodeInCanvas: (
    canvasId: string,
    nodeId: string,
    patch: Partial<{ title: string; category: NodeCategory; status: DevStatus; shortId: string; locked: boolean; groupColor: string }>
  ) => void;
  batchUpdateNodeStatus: (targets: { canvasId: string; nodeId: string }[], status: DevStatus) => void;
  alignNodes: (nodeIds: string[], mode: NodeAlignMode) => void;
  distributeNodes: (nodeIds: string[], axis: NodeDistributeAxis) => void;
  batchSetNodesLock: (nodeIds: string[], locked: boolean) => void;
  deleteNodesBatch: (
    nodeIds: string[],
    protectLocked?: boolean
  ) => { deleted: number; skippedLocked: number };
  selectAllNodes: () => number;
  clearNodeSelection: () => void;
  pasteClipboardNodes: (
    payload: CanvasClipboardPayload,
    options?: { anchorFlowPos?: { x: number; y: number }; stepCount?: number }
  ) => string[];
  createPortalNode: (sourceCanvasId: string, sourceNodeId: string, targetCanvasId: string) => GameNode | null;
  addGroupNode: (position?: { x: number; y: number }, title?: string, color?: string) => GameNode;
  wrapNodesInGroup: (nodeIds: string[], title?: string, color?: string) => GameNode | null;
  assignNodeToGroup: (nodeId: string, targetGroupId: string | null) => boolean;
  ungroupNode: (groupId: string) => void;
  fitGroupToChildren: (groupId: string) => void;
  deleteNode: (nodeId: string) => void;
  resizeNode: (
    nodeId: string,
    size: { width?: number; height?: number; x?: number; y?: number },
    recordHistory?: boolean
  ) => void;
  resetNodeSize: (nodeId: string) => void;
  applyAutoLayout: (direction?: 'LR' | 'TB') => void;

  // Content blocks inside node
  addBlock: (nodeId: string, kind: 'markdown' | 'table' | 'image', initial?: Partial<ContentBlock>) => void;
  updateBlock: (nodeId: string, blockId: string, patch: Partial<ContentBlock>) => void;
  moveBlock: (nodeId: string, blockId: string, dir: 'up' | 'down') => void;
  duplicateBlock: (nodeId: string, blockId: string) => void;
  deleteBlock: (nodeId: string, blockId: string) => void;

  // Custom ports
  addPort: (nodeId: string, side: 'in' | 'out', label: string) => void;
  deletePort: (nodeId: string, portId: string) => void;

  // Edge label & templates
  updateEdge: (edgeId: string, patch: { label?: string; templateId?: string }) => void;
  deleteEdge: (edgeId: string) => void;

  // Export snapshot
  saveExportSnapshot: (snapshot: ProjectData['lastExportSnapshot']) => void;
}

const clone = <T,>(v: T): T => deepClone(v);

export const useProjectStore = create<ProjectStore>((set, get) => ({
  project: createStarterProject('showcase'),
  projectDir: null,
  theme: 'dark',
  selectedNodeId: null,
  selectedEdgeId: null,
  past: [],
  future: [],
  dirty: false,
  customTemplates: [],

  setTheme: (theme) => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    set({ theme });
  },

  setProjectDir: (projectDir) => set({ projectDir }),

  loadProjectData: (data, dir) =>
    set({
      project: {
        ...data,
        activeCanvasId: data.canvases.some(c => c.id === data.activeCanvasId)
          ? data.activeCanvasId
          : data.canvases[0]?.id ?? data.activeCanvasId,
        canvases: data.canvases.map(c => ({
          ...c,
          nodes: sortNodesParentsFirst(c.nodes)
        }))
      },
      projectDir: dir !== undefined ? dir : get().projectDir,
      selectedNodeId: null,
      selectedEdgeId: null,
      past: [],
      future: [],
      dirty: false
    }),

  resetFromTemplate: (tpl) => {
    get().pushHistory();
    set({
      project: createStarterProject(tpl),
      selectedNodeId: null,
      selectedEdgeId: null,
      dirty: true
    });
  },

  setProjectName: (name) =>
    set(s => ({
      project: { ...s.project, name, updatedAt: new Date().toISOString() },
      dirty: true
    })),

  markSaved: () => set({ dirty: false }),

  setCustomTemplates: (customTemplates) => set({ customTemplates }),

  saveNodeAsTemplate: async (nodeId, name) => {
    const s = get();
    const active = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    const node = active?.nodes.find(n => n.id === nodeId);
    if (!node) return null;
    const tpl = buildCustomTemplateFromNode(node, name);
    const next = [tpl, ...s.customTemplates];
    set({ customTemplates: next });
    await fsAdapter.saveCustomTemplates(next);
    return tpl;
  },

  deleteCustomTemplate: async (templateId) => {
    const next = get().customTemplates.filter(t => t.id !== templateId);
    set({ customTemplates: next });
    await fsAdapter.saveCustomTemplates(next);
  },

  addNodeFromCustomTemplate: (templateId, position) => {
    const s = get();
    const tpl = s.customTemplates.find(t => t.id === templateId);
    if (!tpl) return null;
    s.pushHistory();
    const shortId = nextShortId(s.project, tpl.category);
    const activeCanvas = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    const offset = (activeCanvas?.nodes.length ?? 0) * 24;
    const freshBlocks = tpl.blocks.map(b => ({ ...(clone(b) as ContentBlock), id: uid() }));

    const newNode: GameNode = {
      id: `n_${uid()}`,
      type: 'gameNode',
      position: position ?? { x: 180 + offset, y: 120 + offset },
      data: {
        shortId,
        title: tpl.title,
        category: tpl.category,
        status: 'draft',
        blocks: freshBlocks,
        ports: tpl.ports.map(p => ({ id: `p_${uid()}`, ...p })),
        updatedAt: new Date().toISOString()
      }
    };

    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId ? { ...c, nodes: [...c.nodes, newNode] } : c
        ),
        updatedAt: new Date().toISOString()
      },
      selectedNodeId: newNode.id,
      dirty: true
    }));

    return newNode;
  },

  pushHistory: () =>
    set(s => ({
      past: [...s.past.slice(-29), clone(s.project)],
      future: []
    })),

  undo: () =>
    set(s => {
      if (!s.past.length) return s;
      const previous = s.past[s.past.length - 1];
      const activeCanvas = previous.canvases.find(c => c.id === previous.activeCanvasId);
      const validNodeId =
        s.selectedNodeId && activeCanvas?.nodes.some(n => n.id === s.selectedNodeId)
          ? s.selectedNodeId
          : null;
      const validEdgeId =
        s.selectedEdgeId && activeCanvas?.edges.some(e => e.id === s.selectedEdgeId)
          ? s.selectedEdgeId
          : null;
      return {
        project: previous,
        past: s.past.slice(0, -1),
        future: [clone(s.project), ...s.future.slice(0, 29)],
        selectedNodeId: validNodeId,
        selectedEdgeId: validEdgeId,
        dirty: true
      };
    }),

  redo: () =>
    set(s => {
      if (!s.future.length) return s;
      const next = s.future[0];
      const activeCanvas = next.canvases.find(c => c.id === next.activeCanvasId);
      const validNodeId =
        s.selectedNodeId && activeCanvas?.nodes.some(n => n.id === s.selectedNodeId)
          ? s.selectedNodeId
          : null;
      const validEdgeId =
        s.selectedEdgeId && activeCanvas?.edges.some(e => e.id === s.selectedEdgeId)
          ? s.selectedEdgeId
          : null;
      return {
        project: next,
        past: [...s.past, clone(s.project)],
        future: s.future.slice(1),
        selectedNodeId: validNodeId,
        selectedEdgeId: validEdgeId,
        dirty: true
      };
    }),

  setActiveCanvas: (canvasId) =>
    set(s => ({
      project: { ...s.project, activeCanvasId: canvasId },
      selectedNodeId: null,
      selectedEdgeId: null
    })),

  addCanvas: (name) => {
    get().pushHistory();
    set(s => {
      const idx = s.project.canvases.length + 1;
      const id = `canvas_${uid()}`;
      const newCanvas = {
        id,
        name: name || `${String(idx).padStart(2, '0')}_新画布`,
        nodes: [],
        edges: []
      };
      return {
        project: {
          ...s.project,
          activeCanvasId: id,
          canvases: [...s.project.canvases, newCanvas],
          updatedAt: new Date().toISOString()
        },
        selectedNodeId: null,
        selectedEdgeId: null,
        dirty: true
      };
    });
  },

  renameCanvas: (canvasId, name) => {
    const clean = name.trim();
    if (!clean) return;
    const target = get().project.canvases.find(c => c.id === canvasId);
    if (!target || target.name === clean) return;
    get().pushHistory();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c => (c.id === canvasId ? { ...c, name: clean } : c)),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  deleteCanvas: (canvasId) => {
    const s = get();
    if (s.project.canvases.length <= 1) return;
    s.pushHistory();
    const remaining = s.project.canvases.filter(c => c.id !== canvasId);
    set({
      project: {
        ...s.project,
        canvases: remaining,
        activeCanvasId: s.project.activeCanvasId === canvasId ? remaining[0].id : s.project.activeCanvasId,
        updatedAt: new Date().toISOString()
      },
      selectedNodeId: null,
      selectedEdgeId: null,
      dirty: true
    });
  },

  setSelectedNodeId: (selectedNodeId) => set({ selectedNodeId, selectedEdgeId: null }),
  setSelectedEdgeId: (selectedEdgeId) => set({ selectedEdgeId, selectedNodeId: null }),

  onNodesChange: (changes) => {
    const isContentMutation = changes.some(c => c.type !== 'select' && c.type !== 'dimensions');
    set(s => {
      const removedIds = new Set<string>();
      const canvases = s.project.canvases.map(c => {
        if (c.id !== s.project.activeCanvasId) return c;
        const removeChanges = changes.filter(ch => ch.type === 'remove');
        let workingNodes = c.nodes;
        let remainingChanges = changes;
        if (removeChanges.length > 0) {
          const groupRemoveIds = new Set<string>();
          removeChanges.forEach(ch => {
            if (ch.type !== 'remove') return;
            removedIds.add(ch.id);
            const node = workingNodes.find(n => n.id === ch.id);
            if (node && isGroupNode(node)) groupRemoveIds.add(ch.id);
          });
          if (groupRemoveIds.size > 0) {
            groupRemoveIds.forEach(gid => {
              workingNodes = ungroupAndRemoveGroup(workingNodes, gid);
            });
            remainingChanges = changes.filter(ch => !(ch.type === 'remove' && groupRemoveIds.has(ch.id)));
          }
        }
        const applied = applyNodeChanges(remainingChanges, workingNodes);
        const nextNodes = removedIds.size > 0 ? sortNodesParentsFirst(applied) : applied;
        const nextEdges =
          removedIds.size > 0
            ? c.edges.filter(e => !removedIds.has(e.source) && !removedIds.has(e.target))
            : c.edges;
        return { ...c, nodes: nextNodes, edges: nextEdges };
      });
      const activeAfter = canvases.find(c => c.id === s.project.activeCanvasId);
      const nextSelectedNodeId =
        s.selectedNodeId && removedIds.has(s.selectedNodeId) ? null : s.selectedNodeId;
      const nextSelectedEdgeId =
        s.selectedEdgeId && activeAfter && !activeAfter.edges.some(e => e.id === s.selectedEdgeId)
          ? null
          : s.selectedEdgeId;
      return {
        project: {
          ...s.project,
          canvases,
          updatedAt: isContentMutation ? new Date().toISOString() : s.project.updatedAt
        },
        selectedNodeId: nextSelectedNodeId,
        selectedEdgeId: nextSelectedEdgeId,
        dirty: isContentMutation ? true : s.dirty
      };
    });
  },

  onEdgesChange: (changes) => {
    const isContentMutation = changes.some(c => c.type !== 'select');
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id === s.project.activeCanvasId
            ? { ...c, edges: applyEdgeChanges(changes, c.edges) }
            : c
        ),
        updatedAt: isContentMutation ? new Date().toISOString() : s.project.updatedAt
      },
      dirty: isContentMutation ? true : s.dirty
    }));
  },

  onConnect: (connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    const active = get().project.canvases.find(c => c.id === get().project.activeCanvasId);
    const srcNode = active?.nodes.find(n => n.id === connection.source);
    const dstNode = active?.nodes.find(n => n.id === connection.target);
    if (!srcNode || !dstNode || isGroupNode(srcNode) || isGroupNode(dstNode)) return;
    get().pushHistory();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c => {
          if (c.id !== s.project.activeCanvasId) return c;
          const newEdge = buildDefaultEdge(connection);
          return { ...c, edges: addEdge(newEdge, c.edges) };
        }),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  addNodeFromTemplate: (templateId, position) => {
    const s = get();
    s.pushHistory();
    const tpl = NODE_TEMPLATES.find(t => t.id === templateId) || NODE_TEMPLATES[0];
    const shortId = nextShortId(s.project, tpl.category);
    const activeCanvas = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    const offset = (activeCanvas?.nodes.length ?? 0) * 24;

    const newNode: GameNode = {
      id: `n_${uid()}`,
      type: 'gameNode',
      position: position ?? { x: 180 + offset, y: 120 + offset },
      data: {
        shortId,
        title: tpl.title,
        category: tpl.category,
        status: 'draft',
        blocks: tpl.blocks(),
        ports: (tpl.ports ?? []).map(p => ({ id: `p_${uid()}`, ...p })),
        updatedAt: new Date().toISOString()
      }
    };

    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId ? { ...c, nodes: [...c.nodes, newNode] } : c
        ),
        updatedAt: new Date().toISOString()
      },
      selectedNodeId: newNode.id,
      dirty: true
    }));

    return newNode;
  },

  addNodeAndConnect: (templateId, position, origin) => {
    const s = get();
    s.pushHistory();
    const tpl = NODE_TEMPLATES.find(t => t.id === templateId) || NODE_TEMPLATES[0];
    const shortId = nextShortId(s.project, tpl.category);

    const newNode: GameNode = {
      id: `n_${uid()}`,
      type: 'gameNode',
      position,
      data: {
        shortId,
        title: tpl.title,
        category: tpl.category,
        status: 'draft',
        blocks: tpl.blocks(),
        ports: (tpl.ports ?? []).map(p => ({ id: `p_${uid()}`, ...p })),
        updatedAt: new Date().toISOString()
      }
    };

    const connection: Connection =
      origin.handleType === 'source'
        ? {
            source: origin.nodeId,
            sourceHandle: origin.handleId ?? 'default-out',
            target: newNode.id,
            targetHandle: 'default-in'
          }
        : {
            source: newNode.id,
            sourceHandle: 'default-out',
            target: origin.nodeId,
            targetHandle: origin.handleId ?? 'default-in'
          };

    const newEdge = buildDefaultEdge(connection);

    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId
            ? { ...c, nodes: [...c.nodes, newNode], edges: addEdge(newEdge, c.edges) }
            : c
        ),
        updatedAt: new Date().toISOString()
      },
      selectedNodeId: newNode.id,
      dirty: true
    }));

    return newNode;
  },

  addNodeWithBlock: (category, title, block, position) => {
    const s = get();
    s.pushHistory();
    const shortId = nextShortId(s.project, category);
    const activeCanvas = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    const offset = (activeCanvas?.nodes.length ?? 0) * 24;

    const newNode: GameNode = {
      id: `n_${uid()}`,
      type: 'gameNode',
      position: position ?? { x: 200 + offset, y: 140 + offset },
      data: {
        shortId,
        title,
        category,
        status: 'draft',
        blocks: [block],
        ports: [],
        updatedAt: new Date().toISOString()
      }
    };

    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId ? { ...c, nodes: [...c.nodes, newNode] } : c
        ),
        updatedAt: new Date().toISOString()
      },
      selectedNodeId: newNode.id,
      dirty: true
    }));

    return newNode;
  },

  updateNodeMeta: (nodeId, patch) => {
    if (patch.category !== undefined || patch.status !== undefined || patch.locked !== undefined) {
      get().pushHistory();
    }
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n =>
                  n.id === nodeId
                    ? { ...n, data: { ...n.data, ...patch, updatedAt: new Date().toISOString() } }
                    : n
                )
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  updateNodeInCanvas: (canvasId, nodeId, patch) =>
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== canvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n =>
                  n.id === nodeId
                    ? { ...n, data: { ...n.data, ...patch, updatedAt: new Date().toISOString() } }
                    : n
                )
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    })),

  batchUpdateNodeStatus: (targets, status) => {
    if (!targets.length) return;
    get().pushHistory();
    const keySet = new Set(targets.map(t => `${t.canvasId}::${t.nodeId}`));
    const now = new Date().toISOString();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c => ({
          ...c,
          nodes: c.nodes.map(n =>
            keySet.has(`${c.id}::${n.id}`) ? { ...n, data: { ...n.data, status, updatedAt: now } } : n
          )
        })),
        updatedAt: now
      },
      dirty: true
    }));
  },

  alignNodes: (nodeIds, mode) => {
    if (nodeIds.length < 2) return;
    const s = get();
    const active = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    if (!active) return;
    s.pushHistory();
    const aligned = alignSelectedNodes(active.nodes, nodeIds, mode);
    const now = new Date().toISOString();
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId ? { ...c, nodes: aligned } : c
        ),
        updatedAt: now
      },
      dirty: true
    }));
  },

  distributeNodes: (nodeIds, axis) => {
    if (nodeIds.length < 3) return;
    const s = get();
    const active = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    if (!active) return;
    s.pushHistory();
    const distributed = distributeSelectedNodes(active.nodes, nodeIds, axis);
    const now = new Date().toISOString();
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId ? { ...c, nodes: distributed } : c
        ),
        updatedAt: now
      },
      dirty: true
    }));
  },

  batchSetNodesLock: (nodeIds, locked) => {
    if (!nodeIds.length) return;
    const idSet = new Set(nodeIds);
    get().pushHistory();
    const now = new Date().toISOString();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n =>
                  idSet.has(n.id) && !isGroupNode(n) && !n.data.portalTarget
                    ? { ...n, data: { ...n.data, locked, updatedAt: now } }
                    : n
                )
              }
        ),
        updatedAt: now
      },
      dirty: true
    }));
  },

  deleteNodesBatch: (nodeIds, protectLocked = true) => {
    const s = get();
    const active = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    if (!active || !nodeIds.length) return { deleted: 0, skippedLocked: 0 };

    const toDelete = new Set<string>();
    let skippedLocked = 0;
    for (const id of nodeIds) {
      const node = active.nodes.find(n => n.id === id);
      if (!node) continue;
      if (protectLocked && node.data.locked && !node.data.portalTarget && !isGroupNode(node)) {
        skippedLocked += 1;
        continue;
      }
      toDelete.add(id);
    }

    if (toDelete.size === 0) {
      return { deleted: 0, skippedLocked };
    }

    s.pushHistory();
    const now = new Date().toISOString();
    set(state => {
      let nextSelectedEdgeId = state.selectedEdgeId;
      const canvases = state.project.canvases.map(c => {
        if (c.id !== state.project.activeCanvasId) return c;
        let working = c.nodes;
        for (const id of toDelete) {
          const target = working.find(n => n.id === id);
          if (target && isGroupNode(target)) {
            working = ungroupAndRemoveGroup(working, id);
          }
        }
        const nextNodes = sortNodesParentsFirst(working.filter(n => !toDelete.has(n.id)));
        const nextEdges = c.edges.filter(e => !toDelete.has(e.source) && !toDelete.has(e.target));
        if (nextSelectedEdgeId && !nextEdges.some(e => e.id === nextSelectedEdgeId)) {
          nextSelectedEdgeId = null;
        }
        return { ...c, nodes: nextNodes, edges: nextEdges };
      });

      return {
        project: {
          ...state.project,
          canvases,
          updatedAt: now
        },
        selectedNodeId:
          state.selectedNodeId && toDelete.has(state.selectedNodeId) ? null : state.selectedNodeId,
        selectedEdgeId: nextSelectedEdgeId,
        dirty: true
      };
    });

    return { deleted: toDelete.size, skippedLocked };
  },

  selectAllNodes: () => {
    const s = get();
    const active = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    if (!active || active.nodes.length === 0) return 0;
    const firstId = active.nodes[0].id;
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id !== state.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n => ({ ...n, selected: true }))
              }
        )
      },
      selectedNodeId: state.selectedNodeId ?? firstId,
      selectedEdgeId: null
    }));
    return active.nodes.length;
  },

  clearNodeSelection: () =>
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id !== state.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n => (n.selected ? { ...n, selected: false } : n)),
                edges: c.edges.map(e => (e.selected ? { ...e, selected: false } : e))
              }
        )
      },
      selectedNodeId: null,
      selectedEdgeId: null
    })),

  pasteClipboardNodes: (payload, options) => {
    const s = get();
    const pasted = pasteCanvasClipboard(s.project, s.project.activeCanvasId, payload, options);
    if (!pasted || pasted.createdIds.length === 0) return [];
    s.pushHistory();
    const now = new Date().toISOString();
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId ? { ...c, nodes: pasted.nodes, edges: pasted.edges } : c
        ),
        updatedAt: now
      },
      selectedNodeId: pasted.createdIds[0] ?? null,
      selectedEdgeId: null,
      dirty: true
    }));
    return pasted.createdIds;
  },

  createPortalNode: (sourceCanvasId, sourceNodeId, targetCanvasId) => {
    const s = get();
    const srcCanvas = s.project.canvases.find(c => c.id === sourceCanvasId);
    const rawNode = srcCanvas?.nodes.find(n => n.id === sourceNodeId);
    if (!rawNode || isGroupNode(rawNode)) return null;
    // 若对已有代理节点发起代理，自动穿透至真实源节点，禁止套娃代理
    const realCanvasId = rawNode.data.portalTarget ? rawNode.data.portalTarget.canvasId : sourceCanvasId;
    const realNodeId = rawNode.data.portalTarget ? rawNode.data.portalTarget.nodeId : sourceNodeId;
    const realSrcCanvas = s.project.canvases.find(c => c.id === realCanvasId);
    const srcNode = realSrcCanvas?.nodes.find(n => n.id === realNodeId);
    const dstCanvas = s.project.canvases.find(c => c.id === targetCanvasId);
    if (!srcNode || isGroupNode(srcNode) || !dstCanvas || realCanvasId === targetCanvasId) return null;

    s.pushHistory();
    const offset = dstCanvas.nodes.length * 24;
    const now = new Date().toISOString();
    const portalNode: GameNode = {
      id: `n_portal_${uid()}`,
      type: 'gameNode',
      position: { x: 160 + offset, y: 140 + offset },
      data: {
        shortId: `PTR-${srcNode.data.shortId}`,
        title: srcNode.data.title,
        category: srcNode.data.category,
        status: srcNode.data.status,
        blocks: [],
        ports: [],
        portalTarget: { canvasId: realCanvasId, nodeId: realNodeId },
        updatedAt: now
      }
    };

    set(state => ({
      project: {
        ...state.project,
        activeCanvasId: targetCanvasId,
        canvases: state.project.canvases.map(c =>
          c.id === targetCanvasId ? { ...c, nodes: [...c.nodes, portalNode] } : c
        ),
        updatedAt: now
      },
      selectedNodeId: portalNode.id,
      dirty: true
    }));

    return portalNode;
  },

  addGroupNode: (position, title, color) => {
    const s = get();
    s.pushHistory();
    const shortId = nextGroupShortId(s.project);
    const activeCanvas = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    const groupCount = (activeCanvas?.nodes ?? []).filter(isGroupNode).length;
    const pickedColor = color || GROUP_COLOR_PRESETS[groupCount % GROUP_COLOR_PRESETS.length].color;
    const offset = groupCount * 32;
    const now = new Date().toISOString();

    const groupNode: GameNode = {
      id: `grp_${uid()}`,
      type: 'groupNode',
      position: position ?? { x: 80 + offset, y: 80 + offset },
      style: { width: DEFAULT_GROUP_WIDTH, height: DEFAULT_GROUP_HEIGHT },
      width: DEFAULT_GROUP_WIDTH,
      height: DEFAULT_GROUP_HEIGHT,
      zIndex: -1,
      data: {
        shortId,
        title: title?.trim() || `功能分组 ${groupCount + 1}`,
        category: 'note',
        status: 'draft',
        blocks: [],
        ports: [],
        isGroup: true,
        groupColor: pickedColor,
        updatedAt: now
      }
    };

    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId
            ? { ...c, nodes: sortNodesParentsFirst([groupNode, ...c.nodes]) }
            : c
        ),
        updatedAt: now
      },
      selectedNodeId: groupNode.id,
      dirty: true
    }));

    return groupNode;
  },

  wrapNodesInGroup: (nodeIds, title, color) => {
    const s = get();
    const activeCanvas = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    if (!activeCanvas) return null;

    const nodeMap = new Map(activeCanvas.nodes.map(n => [n.id, n]));
    const targets = nodeIds
      .map(id => nodeMap.get(id))
      .filter((n): n is GameNode => Boolean(n && !isGroupNode(n)));
    if (targets.length === 0) return null;

    s.pushHistory();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const absById = new Map<string, { x: number; y: number }>();

    for (const target of targets) {
      const abs = getNodeAbsolutePosition(target, nodeMap);
      const dim = getNodeDimensions(target);
      absById.set(target.id, abs);
      minX = Math.min(minX, abs.x);
      minY = Math.min(minY, abs.y);
      maxX = Math.max(maxX, abs.x + dim.width);
      maxY = Math.max(maxY, abs.y + dim.height);
    }

    const groupX = Math.round(minX - GROUP_PADDING_X);
    const groupY = Math.round(minY - GROUP_HEADER_HEIGHT - 16);
    const groupW = Math.max(320, Math.round(maxX - minX + GROUP_PADDING_X * 2));
    const groupH = Math.max(220, Math.round(maxY - minY + GROUP_HEADER_HEIGHT + 16 + GROUP_PADDING_BOTTOM));

    const shortId = nextGroupShortId(s.project);
    const groupCount = activeCanvas.nodes.filter(isGroupNode).length;
    const pickedColor = color || GROUP_COLOR_PRESETS[groupCount % GROUP_COLOR_PRESETS.length].color;
    const now = new Date().toISOString();

    const groupNode: GameNode = {
      id: `grp_${uid()}`,
      type: 'groupNode',
      position: { x: groupX, y: groupY },
      style: { width: groupW, height: groupH },
      width: groupW,
      height: groupH,
      zIndex: -1,
      data: {
        shortId,
        title: title?.trim() || (targets.length === 1 ? `${targets[0].data.title} 分组` : `系统分组 ${groupCount + 1}`),
        category: 'note',
        status: 'draft',
        blocks: [],
        ports: [],
        isGroup: true,
        groupColor: pickedColor,
        updatedAt: now
      }
    };

    const targetSet = new Set(targets.map(t => t.id));
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c => {
          if (c.id !== state.project.activeCanvasId) return c;
          const updated = c.nodes.map(n => {
            if (!targetSet.has(n.id)) return n;
            const abs = absById.get(n.id) ?? n.position;
            const nextChild: GameNode = {
              ...n,
              parentId: groupNode.id,
              expandParent: true,
              position: {
                x: Math.round(abs.x - groupX),
                y: Math.round(abs.y - groupY)
              }
            };
            delete nextChild.extent;
            return nextChild;
          });
          return { ...c, nodes: sortNodesParentsFirst([groupNode, ...updated]) };
        }),
        updatedAt: now
      },
      selectedNodeId: groupNode.id,
      dirty: true
    }));

    return groupNode;
  },

  assignNodeToGroup: (nodeId, targetGroupId) => {
    const s = get();
    const activeCanvas = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    if (!activeCanvas) return false;
    const target = activeCanvas.nodes.find(n => n.id === nodeId);
    if (!target || isGroupNode(target)) return false;
    if ((target.parentId ?? null) === targetGroupId) return false;

    s.pushHistory();
    const now = new Date().toISOString();
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId
            ? { ...c, nodes: assignNodeToGroupUtil(c.nodes, nodeId, targetGroupId) }
            : c
        ),
        updatedAt: now
      },
      dirty: true
    }));
    return true;
  },

  ungroupNode: (groupId) => {
    const s = get();
    const activeCanvas = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    const group = activeCanvas?.nodes.find(n => n.id === groupId);
    if (!group || !isGroupNode(group)) return;
    s.pushHistory();
    const now = new Date().toISOString();
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId
            ? { ...c, nodes: ungroupAndRemoveGroup(c.nodes, groupId) }
            : c
        ),
        updatedAt: now
      },
      selectedNodeId: state.selectedNodeId === groupId ? null : state.selectedNodeId,
      dirty: true
    }));
  },

  fitGroupToChildren: (groupId) => {
    const s = get();
    const activeCanvas = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    const group = activeCanvas?.nodes.find(n => n.id === groupId);
    if (!group || !isGroupNode(group)) return;
    s.pushHistory();
    const now = new Date().toISOString();
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId
            ? { ...c, nodes: fitGroupBoundsToChildren(c.nodes, groupId) }
            : c
        ),
        updatedAt: now
      },
      dirty: true
    }));
  },

  deleteNode: (nodeId) => {
    get().pushHistory();
    set(s => {
      let nextSelectedEdgeId = s.selectedEdgeId;
      const canvases = s.project.canvases.map(c => {
        if (c.id !== s.project.activeCanvasId) return c;
        const target = c.nodes.find(n => n.id === nodeId);
        const nextNodes =
          target && isGroupNode(target)
            ? ungroupAndRemoveGroup(c.nodes, nodeId)
            : c.nodes.filter(n => n.id !== nodeId);
        const nextEdges = c.edges.filter(e => e.source !== nodeId && e.target !== nodeId);
        if (nextSelectedEdgeId && !nextEdges.some(e => e.id === nextSelectedEdgeId)) {
          nextSelectedEdgeId = null;
        }
        return {
          ...c,
          nodes: nextNodes,
          edges: nextEdges
        };
      });
      return {
        project: {
          ...s.project,
          canvases,
          updatedAt: new Date().toISOString()
        },
        selectedNodeId: s.selectedNodeId === nodeId ? null : s.selectedNodeId,
        selectedEdgeId: nextSelectedEdgeId,
        dirty: true
      };
    });
  },

  applyAutoLayout: (direction = 'LR') => {
    const s = get();
    const active = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    if (!active || active.nodes.length === 0) return;
    s.pushHistory();
    const layoutedNodes = getLayoutedNodes(active.nodes, active.edges, direction);
    set(state => ({
      project: {
        ...state.project,
        canvases: state.project.canvases.map(c =>
          c.id === state.project.activeCanvasId ? { ...c, nodes: layoutedNodes } : c
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  addBlock: (nodeId, kind, initial) => {
    get().pushHistory();
    let block: ContentBlock;
    if (kind === 'markdown') {
      block = { id: uid(), kind: 'markdown', title: '说明文本', content: '', ...initial } as ContentBlock;
    } else if (kind === 'table') {
      block = {
        id: uid(),
        kind: 'table',
        title: '新数据表',
        columns: ['字段', '值', '说明'],
        rows: [['示例', '100', '双击表格进入宽屏编辑']],
        ...initial
      } as ContentBlock;
    } else {
      block = {
        id: uid(),
        kind: 'image',
        filename: 'image.png',
        src: '',
        description: '',
        collapsed: false,
        previewSize: 'md',
        ...initial
      } as ContentBlock;
    }

    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n =>
                  n.id === nodeId
                    ? { ...n, data: { ...n.data, blocks: [...n.data.blocks, block], updatedAt: new Date().toISOString() } }
                    : n
                )
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  updateBlock: (nodeId, blockId, patch) =>
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n =>
                  n.id === nodeId
                    ? {
                        ...n,
                        data: {
                          ...n.data,
                          blocks: n.data.blocks.map(b => (b.id === blockId ? ({ ...b, ...patch } as ContentBlock) : b)),
                          updatedAt: new Date().toISOString()
                        }
                      }
                    : n
                )
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    })),

  moveBlock: (nodeId, blockId, dir) => {
    get().pushHistory();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n => {
                  if (n.id !== nodeId) return n;
                  const idx = n.data.blocks.findIndex(b => b.id === blockId);
                  const nextIdx = dir === 'up' ? idx - 1 : idx + 1;
                  if (idx < 0 || nextIdx < 0 || nextIdx >= n.data.blocks.length) return n;
                  const nextBlocks = [...n.data.blocks];
                  [nextBlocks[idx], nextBlocks[nextIdx]] = [nextBlocks[nextIdx], nextBlocks[idx]];
                  return { ...n, data: { ...n.data, blocks: nextBlocks, updatedAt: new Date().toISOString() } };
                })
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  duplicateBlock: (nodeId, blockId) => {
    get().pushHistory();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n => {
                  if (n.id !== nodeId) return n;
                  const idx = n.data.blocks.findIndex(b => b.id === blockId);
                  if (idx < 0) return n;
                  const copy = clone(n.data.blocks[idx]);
                  copy.id = `blk_${uid()}`;
                  if ('title' in copy && copy.title) copy.title = `${copy.title} (副本)`;
                  const nextBlocks = [...n.data.blocks];
                  nextBlocks.splice(idx + 1, 0, copy);
                  return { ...n, data: { ...n.data, blocks: nextBlocks, updatedAt: new Date().toISOString() } };
                })
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  deleteBlock: (nodeId, blockId) => {
    get().pushHistory();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n =>
                  n.id === nodeId
                    ? {
                        ...n,
                        data: {
                          ...n.data,
                          blocks: n.data.blocks.filter(b => b.id !== blockId),
                          updatedAt: new Date().toISOString()
                        }
                      }
                    : n
                )
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  addPort: (nodeId, side, label) => {
    get().pushHistory();
    const port: CustomPort = { id: `p_${uid()}`, side, label: label.trim() || (side === 'in' ? '输入口' : '输出口') };
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n =>
                  n.id === nodeId
                    ? { ...n, data: { ...n.data, ports: [...n.data.ports, port], updatedAt: new Date().toISOString() } }
                    : n
                )
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  deletePort: (nodeId, portId) => {
    get().pushHistory();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n =>
                  n.id === nodeId
                    ? { ...n, data: { ...n.data, ports: n.data.ports.filter(p => p.id !== portId) } }
                    : n
                ),
                edges: c.edges.filter(e => e.sourceHandle !== portId && e.targetHandle !== portId)
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  updateEdge: (edgeId, patch) =>
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                edges: c.edges.map(e => {
                  if (e.id !== edgeId) return e;
                  const tpl = patch.templateId ? EDGE_TEMPLATES.find(t => t.id === patch.templateId) : null;
                  const color = tpl ? tpl.color : e.data?.color || '#818cf8';
                  const dashed = tpl ? Boolean(tpl.dashed) : Boolean(e.data?.dashed);
                  return {
                    ...e,
                    label: patch.label !== undefined ? patch.label : tpl ? tpl.label : e.label,
                    style: { stroke: color, strokeDasharray: dashed ? '5 5' : undefined },
                    data: { ...e.data, templateId: tpl ? tpl.id : e.data?.templateId, color, dashed }
                  };
                })
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    })),

  deleteEdge: (edgeId) => {
    get().pushHistory();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : { ...c, edges: c.edges.filter(e => e.id !== edgeId) }
        ),
        updatedAt: new Date().toISOString()
      },
      selectedEdgeId: s.selectedEdgeId === edgeId ? null : s.selectedEdgeId,
      dirty: true
    }));
  },

  saveExportSnapshot: (lastExportSnapshot) =>
    set(s => ({
      project: { ...s.project, lastExportSnapshot },
      dirty: true
    })),

  resizeNode: (nodeId, size, recordHistory = false) => {
    if (recordHistory) get().pushHistory();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n => {
                  if (n.id !== nodeId) return n;
                  const nextStyle: CSSProperties = { ...(n.style ?? {}) };
                  const isGrp = isGroupNode(n);
                  const maxW = isGrp ? 2400 : 960;
                  const maxH = isGrp ? 1800 : 1200;
                  const minW = isGrp ? 260 : 240;
                  const minH = isGrp ? 180 : 140;
                  if (typeof size.width === 'number' && Number.isFinite(size.width)) {
                    nextStyle.width = Math.round(Math.min(maxW, Math.max(minW, size.width)));
                  }
                  if (typeof size.height === 'number' && Number.isFinite(size.height)) {
                    nextStyle.height = Math.round(Math.min(maxH, Math.max(minH, size.height)));
                  }
                  const nextPos =
                    typeof size.x === 'number' && typeof size.y === 'number'
                      ? { x: Math.round(size.x), y: Math.round(size.y) }
                      : n.position;
                  return {
                    ...n,
                    position: nextPos,
                    style: nextStyle,
                    width: typeof nextStyle.width === 'number' ? nextStyle.width : n.width,
                    height: typeof nextStyle.height === 'number' ? nextStyle.height : n.height
                  };
                })
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  },

  resetNodeSize: (nodeId) => {
    get().pushHistory();
    set(s => ({
      project: {
        ...s.project,
        canvases: s.project.canvases.map(c =>
          c.id !== s.project.activeCanvasId
            ? c
            : {
                ...c,
                nodes: c.nodes.map(n => {
                  if (n.id !== nodeId) return n;
                  const restStyle = { ...(n.style ?? {}) };
                  delete restStyle.width;
                  delete restStyle.height;
                  const hasStyle = Object.keys(restStyle).length > 0;
                  const next: GameNode = {
                    ...n,
                    style: hasStyle ? restStyle : undefined
                  };
                  delete next.width;
                  delete next.height;
                  return next;
                })
              }
        ),
        updatedAt: new Date().toISOString()
      },
      dirty: true
    }));
  }
}));
