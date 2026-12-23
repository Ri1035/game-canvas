import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type NodeTypes,
  type OnConnectStartParams
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  BoxSelect,
  ChevronsLeftRight,
  EyeOff,
  GripVertical,
  Hand,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  SlidersHorizontal,
  Wand2
} from 'lucide-react';
import { fsAdapter } from './adapters/fsAdapter';
import { AiSettingsModal } from './components/AiSettingsModal';
import { AssistantPanel } from './components/AssistantPanel';
import { CanvasGroupNode } from './components/CanvasGroupNode';
import {
  ConfirmDialog,
  ExportPreviewModal,
  ImportMarkdownModal,
  SnapshotsModal
} from './components/CanvasModals';
import { CanvasNode, CanvasNodeContext } from './components/CanvasNode';
import {
  EdgeQuickEditPopover,
  QuickAddConnectMenu,
  type EdgeQuickEditState,
  type QuickAddMenuState
} from './components/CanvasQuickPopovers';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { ContextMenu, type ContextMenuTarget } from './components/ContextMenu';
import { GlobalTableView } from './components/GlobalTableView';
import { InspectorPanel } from './components/InspectorPanel';
import { MarkdownModal } from './components/MarkdownModal';
import { MultiSelectToolbar } from './components/MultiSelectToolbar';
import {
  PinnedCardsOverlay,
  ReviewToolbar,
  SplitCanvasPane,
  StatusBar,
  WalkthroughOverlay
} from './components/ReviewOverlays';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { KOKA_DND_MIME, SidebarTree, type SidebarDragPayload } from './components/SidebarTree';
import { TableModal } from './components/TableModal';
import { TopToolbar } from './components/TopToolbar';
import { useAgentBridge } from './hooks/useAgentBridge';
import { useAppSettings } from './hooks/useAppSettings';
import { useAutoSave } from './hooks/useAutoSave';
import { useCanvasPaste } from './hooks/useCanvasPaste';
import { useCanvasShortcuts } from './hooks/useCanvasShortcuts';
import { useCommandPaletteActions } from './hooks/useCommandPaletteActions';
import { useProjectIO, type ConfirmDialogRequest } from './hooks/useProjectIO';
import { lintProject, type LintIssue } from './services/canvasAgent';
import { useProjectStore, type ConnectOrigin } from './store/useProjectStore';
import type { ProjectTemplateId } from './templates/starterTemplates';
import {
  NODE_TYPE_META,
  type DevStatus,
  type GameEdge,
  type MarkdownBlock,
  type TableBlock
} from './types/schema';
import {
  computeTraceSets,
  findReferencingPortals,
  matchesPerspective,
  type PerspectiveFilter
} from './utils/graphAnalysis';
import {
  findContainingGroup,
  getNodeAbsolutePosition,
  getNodeDimensions,
  isGroupNode
} from './utils/groupUtils';
import {
  buildCanvasClipboard,
  getTopLevelMovableUnits,
  KOKA_CLIPBOARD_MARKER,
  type CanvasClipboardPayload,
  type NodeAlignMode,
  type NodeDistributeAxis
} from './utils/multiSelectUtils';

const nodeTypes: NodeTypes = {
  gameNode: CanvasNode,
  groupNode: CanvasGroupNode
};

const EMPTY_SET = new Set<string>();

const CanvasWorkspace: React.FC = () => {
  const {
    project,
    projectDir,
    theme,
    dirty,
    selectedNodeId,
    onNodesChange,
    onEdgesChange,
    onConnect,
    setSelectedNodeId,
    setSelectedEdgeId,
    setActiveCanvas,
    resetFromTemplate,
    markSaved,
    addCanvas,
    deleteCanvas,
    addNodeFromTemplate,
    addNodeFromCustomTemplate,
    addNodeAndConnect,
    addNodeWithBlock,
    addGroupNode,
    wrapNodesInGroup,
    assignNodeToGroup,
    ungroupNode,
    fitGroupToChildren,
    updateNodeMeta,
    batchUpdateNodeStatus,
    alignNodes,
    distributeNodes,
    batchSetNodesLock,
    deleteNodesBatch,
    selectAllNodes,
    clearNodeSelection,
    pasteClipboardNodes,
    updateEdge,
    deleteNode,
    resetNodeSize,
    deleteEdge,
    applyAutoLayout,
    updateBlock,
    pushHistory,
    undo,
    redo
  } = useProjectStore();

  const { setCenter, fitView, screenToFlowPosition, getZoom } = useReactFlow();

  const [toast, setToast] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  const connectOriginRef = useRef<ConnectOrigin | null>(null);
  const canvasRef = useRef<HTMLElement | null>(null);
  const prevCanvasIdRef = useRef<string>(project.activeCanvasId);
  const clipboardRef = useRef<CanvasClipboardPayload | null>(null);
  const pasteStepRef = useRef<number>(0);

  const [hasNodeClipboard, setHasNodeClipboard] = useState(false);
  const [boxSelectMode, setBoxSelectMode] = useState(false);
  const [tableModalState, setTableModalState] = useState<{ canvasId: string; nodeId: string; blockId: string } | null>(null);
  const [markdownModalState, setMarkdownModalState] = useState<{ canvasId: string; nodeId: string; blockId: string } | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [focusTitleNodeId, setFocusTitleNodeId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogRequest | null>(null);
  const [edgeQuickEdit, setEdgeQuickEdit] = useState<EdgeQuickEditState | null>(null);
  const [rightDragWidth, setRightDragWidth] = useState<number | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({ width: 900, height: 700 });
  const [miniMapNarrowOverride, setMiniMapNarrowOverride] = useState(false);
  const [viewMode, setViewMode] = useState<'canvas' | 'table'>('canvas');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickAddMenu, setQuickAddMenu] = useState<QuickAddMenuState | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<'inspector' | 'assistant'>('inspector');
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('general');
  const [contextMenu, setContextMenu] = useState<ContextMenuTarget | null>(null);

  const [perspective, setPerspective] = useState<PerspectiveFilter>('all');
  const [traceRootId, setTraceRootId] = useState<string | null>(null);
  const [pinnedRefs, setPinnedRefs] = useState<{ canvasId: string; nodeId: string }[]>([]);
  const [walkthroughHistory, setWalkthroughHistory] = useState<string[]>([]);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitCanvasId, setSplitCanvasId] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  const { prefs, updatePrefs } = useAppSettings();

  const {
    autoSaveEnabled,
    lastSavedAt,
    markHydrated,
    recordSavedNow,
    toggleAutoSave: handleToggleAutoSave,
    flushSaveNow
  } = useAutoSave({
    dirty,
    projectDir,
    projectUpdatedAt: project.updatedAt,
    markSaved,
    showToast
  });

  const { bridgeActive, lastAgentSyncAt } = useAgentBridge({
    enabled: prefs.agentBridgeEnabled,
    projectDir,
    projectUpdatedAt: project.updatedAt,
    showToast
  });

  const {
    aiSettings,
    recentProjects,
    snapshotsOpen,
    setSnapshotsOpen,
    snapshotLabel,
    setSnapshotLabel,
    snapshots,
    importModalOpen,
    setImportModalOpen,
    importPasteText,
    setImportPasteText,
    importPlan,
    exportPreview,
    setExportPreview,
    handleSelectFolder,
    handleSwitchRecentProject,
    handleRemoveRecentProject,
    handleOpenExplorer,
    handleSaveProject,
    handleExportMarkdown,
    handleExportTaskPrompt,
    handleOpenImportModal,
    handlePickMarkdownFiles,
    handleParsePastedMarkdown,
    handleConfirmImport,
    handleOpenSnapshots,
    handleCreateSnapshot,
    handleRestoreSnapshot,
    handleReinitBridge,
    handleSaveAiSettings,
    handleQuitApp
  } = useProjectIO({
    markHydrated,
    recordSavedNow,
    flushSaveNow,
    fitView,
    showToast,
    requestConfirm: setConfirmState
  });

  const activeCanvas = useMemo(
    () => project.canvases.find(c => c.id === project.activeCanvasId) ?? project.canvases[0],
    [project]
  );

  // Derive multi-selection state on the active canvas
  const selectedNodes = useMemo(() => {
    const nodes = activeCanvas?.nodes ?? [];
    const rfSelected = nodes.filter(n => n.selected);
    if (rfSelected.length > 0) return rfSelected;
    if (selectedNodeId) {
      const single = nodes.find(n => n.id === selectedNodeId);
      return single ? [single] : [];
    }
    return [];
  }, [activeCanvas, selectedNodeId]);

  const selectedNodeIds = useMemo(() => selectedNodes.map(n => n.id), [selectedNodes]);

  // Keep inspector synced when a single node is box-selected
  useEffect(() => {
    const rfSelected = (activeCanvas?.nodes ?? []).filter(n => n.selected);
    if (rfSelected.length === 1 && selectedNodeId !== rfSelected[0].id) {
      setSelectedNodeId(rfSelected[0].id);
    }
  }, [activeCanvas, selectedNodeId, setSelectedNodeId]);

  const topLevelMovableCount = useMemo(
    () => getTopLevelMovableUnits(activeCanvas?.nodes ?? [], new Set(selectedNodeIds)).length,
    [activeCanvas, selectedNodeIds]
  );

  const regularSelectedNodes = useMemo(
    () => selectedNodes.filter(n => !isGroupNode(n) && !n.data.portalTarget),
    [selectedNodes]
  );

  const allRegularLocked = useMemo(
    () => regularSelectedNodes.length > 0 && regularSelectedNodes.every(n => Boolean(n.data.locked)),
    [regularSelectedNodes]
  );

  const lintIssues = useMemo(() => lintProject(project), [project]);

  const traceResult = useMemo(() => {
    if (!traceRootId || !activeCanvas) return null;
    if (!activeCanvas.nodes.some(n => n.id === traceRootId)) return null;
    return computeTraceSets(activeCanvas.edges, traceRootId);
  }, [activeCanvas, traceRootId]);

  const displayEdges = useMemo<GameEdge[]>(() => {
    const rawEdges = activeCanvas?.edges ?? [];
    if (!traceResult && perspective === 'all') return rawEdges;
    const nodeMap = new Map((activeCanvas?.nodes ?? []).map(n => [n.id, n]));
    return rawEdges.map(edge => {
      if (traceResult) {
        const isHit = traceResult.highlightedEdges.has(edge.id);
        return {
          ...edge,
          animated: isHit,
          style: {
            ...edge.style,
            opacity: isHit ? 1 : 0.14,
            strokeWidth: isHit ? 2.4 : 1.2
          }
        };
      }
      const src = nodeMap.get(edge.source);
      const dst = nodeMap.get(edge.target);
      const bothVisible =
        src &&
        dst &&
        matchesPerspective(src.data.category, perspective) &&
        matchesPerspective(dst.data.category, perspective);
      return {
        ...edge,
        style: {
          ...edge.style,
          opacity: bothVisible ? 1 : 0.16
        }
      };
    });
  }, [activeCanvas, perspective, traceResult]);

  // Fit viewport smoothly whenever active canvas changes
  useEffect(() => {
    if (prevCanvasIdRef.current !== project.activeCanvasId) {
      prevCanvasIdRef.current = project.activeCanvasId;
      setTraceRootId(null);
      setWalkthroughHistory([]);
      const t = window.setTimeout(() => {
        fitView({ padding: 0.16, duration: 260 });
      }, 40);
      return () => window.clearTimeout(t);
    }
  }, [project.activeCanvasId, fitView]);

  const focusNode = useCallback(
    (nodeId: string) => {
      const active = useProjectStore.getState().project.canvases.find(
        c => c.id === useProjectStore.getState().project.activeCanvasId
      );
      const node = active?.nodes.find(n => n.id === nodeId);
      if (!active || !node) return;
      setSelectedNodeId(node.id);
      const nodeMap = new Map(active.nodes.map(n => [n.id, n]));
      const abs = getNodeAbsolutePosition(node, nodeMap);
      const { width: w, height: h } = getNodeDimensions(node);
      setCenter(abs.x + w / 2, abs.y + h / 2, {
        zoom: Math.max(getZoom(), 0.9),
        duration: 420
      });
    },
    [getZoom, setCenter, setSelectedNodeId]
  );

  const jumpToCanvasNode = useCallback(
    (canvasId: string, nodeId: string) => {
      const targetCanvas = useProjectStore.getState().project.canvases.find(c => c.id === canvasId);
      const targetNode = targetCanvas?.nodes.find(n => n.id === nodeId);
      if (!targetCanvas || !targetNode) {
        showToast('目标节点不存在或已被删除');
        return;
      }
      setViewMode('canvas');
      setActiveCanvas(canvasId);
      setSelectedNodeId(nodeId);
      window.setTimeout(() => {
        const nodeMap = new Map(targetCanvas.nodes.map(n => [n.id, n]));
        const abs = getNodeAbsolutePosition(targetNode, nodeMap);
        const { width: w, height: h } = getNodeDimensions(targetNode);
        setCenter(abs.x + w / 2, abs.y + h / 2, {
          zoom: Math.max(getZoom(), 0.9),
          duration: 420
        });
      }, 60);
    },
    [getZoom, setActiveCanvas, setCenter, setSelectedNodeId, showToast]
  );

  const jumpToShortId = useCallback(
    (shortId: string) => {
      const clean = shortId.split(':')[0].trim();
      for (const c of useProjectStore.getState().project.canvases) {
        const found = c.nodes.find(n => !n.data.portalTarget && n.data.shortId === clean);
        if (found) {
          jumpToCanvasNode(c.id, found.id);
          return;
        }
      }
      showToast(`未找到引用节点：${clean}`);
    },
    [jumpToCanvasNode, showToast]
  );

  const handleJumpToIssue = useCallback(
    (issue: LintIssue) => {
      if (!issue.nodeId) return;
      jumpToCanvasNode(issue.canvasId, issue.nodeId);
    },
    [jumpToCanvasNode]
  );

  const handleTogglePin = useCallback((canvasId: string, nodeId: string) => {
    setPinnedRefs(prev => {
      const exists = prev.some(p => p.canvasId === canvasId && p.nodeId === nodeId);
      return exists ? prev.filter(p => !(p.canvasId === canvasId && p.nodeId === nodeId)) : [...prev, { canvasId, nodeId }];
    });
  }, []);

  const handleToggleTrace = useCallback(() => {
    if (traceRootId) {
      setTraceRootId(null);
      return;
    }
    if (!selectedNodeId) {
      showToast('请先选中一个节点再追踪上下游影响链');
      return;
    }
    setTraceRootId(selectedNodeId);
    showToast('已高亮上下游影响链（再按 T 或 Esc 清除）');
  }, [selectedNodeId, showToast, traceRootId]);

  const handleToggleWalkthrough = useCallback(() => {
    if (walkthroughHistory.length > 0) {
      setWalkthroughHistory([]);
      return;
    }
    const startId =
      selectedNodeId && activeCanvas?.nodes.some(n => n.id === selectedNodeId)
        ? selectedNodeId
        : activeCanvas?.nodes[0]?.id;
    if (!startId) {
      showToast('当前画布暂无节点可供推演');
      return;
    }
    setWalkthroughHistory([startId]);
    focusNode(startId);
  }, [activeCanvas, focusNode, selectedNodeId, showToast, walkthroughHistory.length]);

  const handleWalkthroughStep = useCallback(
    (nodeId: string) => {
      setWalkthroughHistory(prev => [...prev, nodeId]);
      focusNode(nodeId);
    },
    [focusNode]
  );

  const handleWalkthroughBack = useCallback(() => {
    setWalkthroughHistory(prev => {
      if (prev.length <= 1) return prev;
      const next = prev.slice(0, -1);
      focusNode(next[next.length - 1]);
      return next;
    });
  }, [focusNode]);

  const handleAutoLayout = useCallback(() => {
    applyAutoLayout('LR');
    window.requestAnimationFrame(() => {
      fitView({ padding: 0.16, duration: 360 });
    });
    showToast('已自动整理节点布局（可 Ctrl+Z 撤销）');
  }, [applyAutoLayout, fitView, showToast]);

  const handleConnectStart = useCallback(
    (_event: MouseEvent | TouchEvent, params: OnConnectStartParams) => {
      if (!params.nodeId) return;
      connectOriginRef.current = {
        nodeId: params.nodeId,
        handleId: params.handleId,
        handleType: params.handleType ?? 'source'
      };
    },
    []
  );

  const handleConnect = useCallback(
    (connection: Parameters<typeof onConnect>[0]) => {
      connectOriginRef.current = null;
      onConnect(connection);
    },
    [onConnect]
  );

  const handleConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent) => {
      const origin = connectOriginRef.current;
      connectOriginRef.current = null;
      if (!origin) return;

      const targetEl = event.target as Element | null;
      if (targetEl?.closest('.react-flow__handle') || !targetEl?.closest('.react-flow__pane')) return;

      const clientX = 'clientX' in event ? event.clientX : event.changedTouches[0]?.clientX ?? 0;
      const clientY = 'clientY' in event ? event.clientY : event.changedTouches[0]?.clientY ?? 0;
      const flowPos = screenToFlowPosition({ x: clientX, y: clientY });
      setQuickAddMenu({
        screenX: Math.min(clientX, Math.max(16, window.innerWidth - 260)),
        screenY: Math.min(clientY, Math.max(60, window.innerHeight - 360)),
        flowPos,
        origin
      });
    },
    [screenToFlowPosition]
  );

  const executeSingleNodeDelete = useCallback(
    (nodeId: string, shortId: string, isPortal: boolean) => {
      const state = useProjectStore.getState();
      const portals = !isPortal
        ? findReferencingPortals(state.project, state.project.activeCanvasId, nodeId)
        : [];
      deleteNode(nodeId);
      if (portals.length > 0) {
        showToast(`已删除 ${shortId}，注意有 ${portals.length} 个跨画布代理已失效`);
      } else {
        showToast(`已删除节点 ${shortId}（可 Ctrl+Z 撤销）`);
      }
    },
    [deleteNode, showToast]
  );

  const handleRequestDeleteNode = useCallback(
    (nodeId: string) => {
      const state = useProjectStore.getState();
      const canvas = state.project.canvases.find(c => c.id === state.project.activeCanvasId);
      const node = canvas?.nodes.find(n => n.id === nodeId);
      if (!node) return;
      if (node.data.locked && !node.data.portalTarget && !isGroupNode(node)) {
        if (prefs.strictRedlineDelete) {
          showToast(`红线节点 ${node.data.shortId} 已锁定：请先点锁解锁，或在设置中关闭「红线强锁定」`);
          return;
        }
        setConfirmState({
          title: `确认删除红线锁定节点 [${node.data.shortId}]？`,
          message: `节点「${node.data.title}」已标记为红线规格。删除后可按 Ctrl+Z 一步撤回。`,
          confirmLabel: '确认删除',
          danger: true,
          onConfirm: () => {
            setConfirmState(null);
            executeSingleNodeDelete(node.id, node.data.shortId, Boolean(node.data.portalTarget));
          }
        });
        return;
      }
      executeSingleNodeDelete(node.id, node.data.shortId, Boolean(node.data.portalTarget));
    },
    [executeSingleNodeDelete, prefs.strictRedlineDelete, showToast]
  );

  const handleBatchDeleteNodes = useCallback(
    (ids: string[]) => {
      if (!ids.length) return;
      if (ids.length === 1) {
        handleRequestDeleteNode(ids[0]);
        return;
      }
      const state = useProjectStore.getState();
      const canvas = state.project.canvases.find(c => c.id === state.project.activeCanvasId);
      if (!canvas) return;

      const lockedCount = canvas.nodes.filter(
        n => ids.includes(n.id) && n.data.locked && !n.data.portalTarget && !isGroupNode(n)
      ).length;

      if (lockedCount > 0 && !prefs.strictRedlineDelete) {
        setConfirmState({
          title: `确认批量删除 ${ids.length} 个选中项？`,
          message: `其中包含 ${lockedCount} 个已锁定的红线规格节点。删除后可按 Ctrl+Z 一步撤回。`,
          confirmLabel: '确认批量删除',
          danger: true,
          onConfirm: () => {
            setConfirmState(null);
            const res = deleteNodesBatch(ids, false);
            showToast(`已批量删除 ${res.deleted} 项（可 Ctrl+Z 撤销）`);
          }
        });
        return;
      }

      const res = deleteNodesBatch(ids, true);
      if (res.deleted === 0 && res.skippedLocked > 0) {
        showToast(`选中的 ${res.skippedLocked} 个红线节点受保护未删除，请先解锁`);
      } else if (res.skippedLocked > 0) {
        showToast(`已删除 ${res.deleted} 项，已自动保护跳过 ${res.skippedLocked} 个红线节点（可 Ctrl+Z 撤销）`);
      } else if (res.deleted > 0) {
        showToast(`已批量删除 ${res.deleted} 项（可 Ctrl+Z 撤销）`);
      }
    },
    [deleteNodesBatch, handleRequestDeleteNode, prefs.strictRedlineDelete, showToast]
  );

  const handleDeleteSelected = useCallback(() => {
    const state = useProjectStore.getState();
    const active = state.project.canvases.find(c => c.id === state.project.activeCanvasId);
    const rfIds = (active?.nodes ?? []).filter(n => n.selected).map(n => n.id);
    if (rfIds.length >= 2) {
      handleBatchDeleteNodes(rfIds);
      return;
    }
    const targetNodeId = rfIds[0] ?? state.selectedNodeId;
    if (targetNodeId) {
      handleRequestDeleteNode(targetNodeId);
    } else if (state.selectedEdgeId) {
      deleteEdge(state.selectedEdgeId);
      showToast('已删除选中连线（可 Ctrl+Z 撤销）');
    }
  }, [deleteEdge, handleBatchDeleteNodes, handleRequestDeleteNode, showToast]);

  // Copy / Paste / Duplicate / Select All
  const handleCopySelection = useCallback(
    (explicitIds?: string[]) => {
      const state = useProjectStore.getState();
      const active = state.project.canvases.find(c => c.id === state.project.activeCanvasId);
      if (!active) return;
      const ids =
        explicitIds && explicitIds.length > 0
          ? explicitIds
          : active.nodes.filter(n => n.selected).map(n => n.id);
      const fallbackIds = ids.length > 0 ? ids : state.selectedNodeId ? [state.selectedNodeId] : [];
      if (!fallbackIds.length) {
        showToast('请先选中要复制的节点或分组');
        return;
      }
      const payload = buildCanvasClipboard(active.id, active.nodes, active.edges, fallbackIds);
      if (!payload) return;
      clipboardRef.current = payload;
      pasteStepRef.current = 0;
      setHasNodeClipboard(true);
      void navigator.clipboard?.writeText(KOKA_CLIPBOARD_MARKER).catch(() => undefined);
      showToast(`已复制 ${payload.nodes.length} 个节点（支持跨画布 Ctrl+V 粘贴）`);
    },
    [showToast]
  );

  const handlePasteInternalNodes = useCallback(
    (anchorFlowPos?: { x: number; y: number }): boolean => {
      const payload = clipboardRef.current;
      if (!payload) return false;
      pasteStepRef.current += 1;
      const created = pasteClipboardNodes(
        payload,
        anchorFlowPos ? { anchorFlowPos } : { stepCount: pasteStepRef.current }
      );
      if (!created.length) return false;
      showToast(`已粘贴 ${created.length} 个节点（可 Ctrl+Z 撤销）`);
      return true;
    },
    [pasteClipboardNodes, showToast]
  );

  const handleDuplicateSelection = useCallback(
    (explicitIds?: string[]) => {
      const state = useProjectStore.getState();
      const active = state.project.canvases.find(c => c.id === state.project.activeCanvasId);
      if (!active) return;
      const ids =
        explicitIds && explicitIds.length > 0
          ? explicitIds
          : active.nodes.filter(n => n.selected).map(n => n.id);
      const fallbackIds = ids.length > 0 ? ids : state.selectedNodeId ? [state.selectedNodeId] : [];
      if (!fallbackIds.length) {
        showToast('请先选中要创建副本的节点或分组');
        return;
      }
      const payload = buildCanvasClipboard(active.id, active.nodes, active.edges, fallbackIds);
      if (!payload) return;
      const created = pasteClipboardNodes(payload, { stepCount: 1 });
      if (created.length > 0) {
        showToast(`已原地创建 ${created.length} 个节点副本（可 Ctrl+Z 撤销）`);
      }
    },
    [pasteClipboardNodes, showToast]
  );

  const handleSelectAllNodes = useCallback(() => {
    setViewMode('canvas');
    const count = selectAllNodes();
    if (count > 0) {
      showToast(`已全选当前画布 ${count} 项`);
    }
  }, [selectAllNodes, showToast]);

  const handleAlignSelection = useCallback(
    (mode: NodeAlignMode) => {
      alignNodes(selectedNodeIds, mode);
      showToast('已对齐选中节点（可 Ctrl+Z 撤销）');
    },
    [alignNodes, selectedNodeIds, showToast]
  );

  const handleDistributeSelection = useCallback(
    (axis: NodeDistributeAxis) => {
      distributeNodes(selectedNodeIds, axis);
      showToast(`已完成${axis === 'horizontal' ? '水平' : '垂直'}等距分布（可 Ctrl+Z 撤销）`);
    },
    [distributeNodes, selectedNodeIds, showToast]
  );

  const handleWrapSelectionInGroup = useCallback(() => {
    const grp = wrapNodesInGroup(selectedNodeIds);
    if (grp) {
      clearNodeSelection();
      setSelectedNodeId(grp.id);
      showToast(`已将选中节点套入新分组「${grp.data.title}」（可 Ctrl+Z 撤销）`);
    }
  }, [clearNodeSelection, selectedNodeIds, setSelectedNodeId, showToast, wrapNodesInGroup]);

  const handleBatchStatusForSelection = useCallback(
    (status: DevStatus) => {
      const targets = regularSelectedNodes.map(n => ({
        canvasId: project.activeCanvasId,
        nodeId: n.id
      }));
      if (!targets.length) return;
      batchUpdateNodeStatus(targets, status);
      showToast(`已批量更新 ${targets.length} 个节点状态（可 Ctrl+Z 撤销）`);
    },
    [batchUpdateNodeStatus, project.activeCanvasId, regularSelectedNodes, showToast]
  );

  const handleBatchToggleLockForSelection = useCallback(() => {
    const nextLocked = !allRegularLocked;
    batchSetNodesLock(selectedNodeIds, nextLocked);
    showToast(nextLocked ? '已批量锁定为红线规格（可 Ctrl+Z 撤销）' : '已批量解除红线锁定（可 Ctrl+Z 撤销）');
  }, [allRegularLocked, batchSetNodesLock, selectedNodeIds, showToast]);

  const handleToggleLeftSidebar = useCallback(() => {
    updatePrefs({ sidebarLeftOpen: !prefs.sidebarLeftOpen });
  }, [prefs.sidebarLeftOpen, updatePrefs]);

  const handleToggleRightSidebar = useCallback(() => {
    updatePrefs({ sidebarRightOpen: !prefs.sidebarRightOpen });
  }, [prefs.sidebarRightOpen, updatePrefs]);

  const editorModalOpen = Boolean(tableModalState || markdownModalState);
  const anyModalOpen = Boolean(
    editorModalOpen ||
      confirmState ||
      searchOpen ||
      snapshotsOpen ||
      exportPreview ||
      aiSettingsOpen ||
      settingsOpen ||
      importModalOpen
  );

  const canSmartPaste = viewMode === 'canvas' && !anyModalOpen && !edgeQuickEdit;

  useCanvasPaste({
    enabled: canSmartPaste,
    canvasRef,
    projectDir,
    screenToFlowPosition,
    addNodeWithBlock,
    onPasteInternalNodes: () => handlePasteInternalNodes(),
    showToast
  });

  const handleShortcutEscape = useCallback(() => {
    setQuickAddMenu(null);
    setContextMenu(null);
    setConfirmState(null);
    setEdgeQuickEdit(null);
    setSearchOpen(false);
    setSnapshotsOpen(false);
    setExportPreview(null);
    setAiSettingsOpen(false);
    setSettingsOpen(false);
    setImportModalOpen(false);
    setTraceRootId(null);
    if (selectedNodes.length >= 2) {
      clearNodeSelection();
    }
  }, [clearNodeSelection, selectedNodes.length, setExportPreview, setImportModalOpen, setSnapshotsOpen]);

  const handleToggleSearch = useCallback(() => {
    setSearchOpen(prev => !prev);
  }, []);

  useCanvasShortcuts({
    viewMode,
    modalOpen: anyModalOpen,
    editorModalOpen,
    onEscape: handleShortcutEscape,
    onToggleSearch: handleToggleSearch,
    onSave: () => void handleSaveProject(),
    onToggleTrace: handleToggleTrace,
    onDeleteSelected: handleDeleteSelected,
    onToggleLeftSidebar: handleToggleLeftSidebar,
    onToggleRightSidebar: handleToggleRightSidebar,
    onUndo: undo,
    onRedo: redo,
    onCopy: () => handleCopySelection(),
    onDuplicate: () => handleDuplicateSelection(),
    onSelectAll: handleSelectAllNodes
  });

  const activeTableInfo = useMemo(() => {
    if (!tableModalState) return null;
    const canvas = project.canvases.find(c => c.id === tableModalState.canvasId);
    const node = canvas?.nodes.find(n => n.id === tableModalState.nodeId);
    const block = node?.data.blocks.find(b => b.id === tableModalState.blockId);
    if (!canvas || !node || !block || block.kind !== 'table') return null;
    return { canvasId: canvas.id, node, block: block as TableBlock };
  }, [project.canvases, tableModalState]);

  const activeMarkdownInfo = useMemo(() => {
    if (!markdownModalState) return null;
    const canvas = project.canvases.find(c => c.id === markdownModalState.canvasId);
    const node = canvas?.nodes.find(n => n.id === markdownModalState.nodeId);
    const block = node?.data.blocks.find(b => b.id === markdownModalState.blockId);
    if (!canvas || !node || !block || block.kind !== 'markdown') return null;
    return { canvasId: canvas.id, node, block: block as MarkdownBlock };
  }, [project.canvases, markdownModalState]);

  const handleSaveBlockWithUndo = useCallback(
    (canvasId: string, nodeId: string, blockId: string, patch: Partial<TableBlock> | Partial<MarkdownBlock>) => {
      useProjectStore.getState().pushHistory();
      if (canvasId === useProjectStore.getState().project.activeCanvasId) {
        updateBlock(nodeId, blockId, patch);
        return;
      }
      useProjectStore.setState(s => ({
        project: {
          ...s.project,
          canvases: s.project.canvases.map(c =>
            c.id !== canvasId
              ? c
              : {
                  ...c,
                  nodes: c.nodes.map(n =>
                    n.id !== nodeId
                      ? n
                      : {
                          ...n,
                          data: {
                            ...n.data,
                            blocks: n.data.blocks.map(b =>
                              b.id === blockId ? ({ ...b, ...patch } as TableBlock | MarkdownBlock) : b
                            ),
                            updatedAt: new Date().toISOString()
                          }
                        }
                  )
                }
          ),
          updatedAt: new Date().toISOString()
        },
        dirty: true
      }));
    },
    [updateBlock]
  );

  const walkthroughCurrentId = walkthroughHistory.length > 0 ? walkthroughHistory[walkthroughHistory.length - 1] : null;
  const isSelectedPinned = Boolean(
    selectedNodeId && pinnedRefs.some(p => p.canvasId === project.activeCanvasId && p.nodeId === selectedNodeId)
  );

  const handleOpenTableModal = useCallback(
    (nodeId: string, blockId: string) => {
      setTableModalState({ canvasId: project.activeCanvasId, nodeId, blockId });
    },
    [project.activeCanvasId]
  );

  const maxRightWidth = Math.max(420, Math.round(viewportWidth * 0.82));
  const standardRightWidth = 380;
  const wideRightWidth = Math.min(maxRightWidth, Math.max(540, Math.round(viewportWidth * 0.48)));
  const expandedRightWidth = Math.min(maxRightWidth, Math.max(760, Math.round(viewportWidth * 0.72)));
  const clampedRightWidth = Math.min(
    maxRightWidth,
    Math.max(320, rightDragWidth ?? prefs.sidebarRightWidth)
  );
  const rightDrawerMode: 'standard' | 'wide' | 'expanded' =
    clampedRightWidth >= Math.min(maxRightWidth - 24, Math.round(viewportWidth * 0.62))
      ? 'expanded'
      : clampedRightWidth >= 460
        ? 'wide'
        : 'standard';

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      setCanvasSize(prev => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode]);

  const isCanvasNarrowForMiniMap =
    canvasSize.width > 0 && (canvasSize.width < 580 || canvasSize.height < 380);

  useEffect(() => {
    if (!isCanvasNarrowForMiniMap && miniMapNarrowOverride) {
      setMiniMapNarrowOverride(false);
    }
  }, [isCanvasNarrowForMiniMap, miniMapNarrowOverride]);

  const miniMapVisible = isCanvasNarrowForMiniMap ? miniMapNarrowOverride : prefs.showMiniMap;

  const handleToggleMiniMap = useCallback(() => {
    if (isCanvasNarrowForMiniMap) {
      setMiniMapNarrowOverride(prev => !prev);
    } else {
      updatePrefs({ showMiniMap: !prefs.showMiniMap });
    }
  }, [isCanvasNarrowForMiniMap, prefs.showMiniMap, updatePrefs]);

  const handleNodeDragStop = useCallback(
    (_event: unknown, draggedNode: { id: string; parentId?: string }) => {
      const state = useProjectStore.getState();
      const active = state.project.canvases.find(c => c.id === state.project.activeCanvasId);
      if (!active) return;
      const hasGroups = active.nodes.some(isGroupNode);
      if (!hasGroups) return;
      const latestNode = active.nodes.find(n => n.id === draggedNode.id);
      if (!latestNode || isGroupNode(latestNode)) return;

      const hitGroup = findContainingGroup(active.nodes, latestNode.id);
      const nextGroupId = hitGroup?.id ?? null;
      const currentGroupId = latestNode.parentId ?? null;
      if (nextGroupId !== currentGroupId) {
        const changed = assignNodeToGroup(latestNode.id, nextGroupId);
        if (changed) {
          showToast(
            hitGroup
              ? `已将 ${latestNode.data.shortId} 移入分组「${hitGroup.data.title}」（可 Ctrl+Z 撤销）`
              : `已将 ${latestNode.data.shortId} 移出分组（可 Ctrl+Z 撤销）`
          );
        }
      }
    },
    [assignNodeToGroup, showToast]
  );

  const handleToggleRightWidth = useCallback(() => {
    const nextWidth =
      rightDrawerMode === 'standard'
        ? wideRightWidth
        : rightDrawerMode === 'wide'
          ? expandedRightWidth
          : standardRightWidth;
    updatePrefs({ sidebarRightWidth: nextWidth });
  }, [expandedRightWidth, rightDrawerMode, updatePrefs, wideRightWidth]);

  const handleStartResizeRightDrawer = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = clampedRightWidth;
      let latest = startWidth;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      const onMove = (ev: MouseEvent) => {
        const delta = startX - ev.clientX;
        latest = Math.min(maxRightWidth, Math.max(320, Math.round(startWidth + delta)));
        setRightDragWidth(latest);
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        setRightDragWidth(null);
        updatePrefs({ sidebarRightWidth: latest });
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [clampedRightWidth, maxRightWidth, updatePrefs]
  );

  const handleFocusMarkdownInDrawer = useCallback(
    (nodeId: string, blockId: string) => {
      setSelectedNodeId(nodeId);
      setRightPanelTab('inspector');
      const nextPrefs: Partial<typeof prefs> = {};
      if (!prefs.sidebarRightOpen) nextPrefs.sidebarRightOpen = true;
      if (prefs.sidebarRightWidth < 500) nextPrefs.sidebarRightWidth = wideRightWidth;
      if (Object.keys(nextPrefs).length > 0) {
        updatePrefs(nextPrefs);
      }
      setFocusedBlockId(blockId);
    },
    [prefs.sidebarRightOpen, prefs.sidebarRightWidth, setSelectedNodeId, updatePrefs, wideRightWidth]
  );

  const { paletteNodes, paletteCommands } = useCommandPaletteActions({
    project,
    projectDir,
    theme,
    viewMode,
    setViewMode,
    boxSelectMode,
    onToggleBoxSelectMode: () => setBoxSelectMode(prev => !prev),
    miniMapVisible,
    isCanvasNarrowForMiniMap,
    sidebarLeftOpen: prefs.sidebarLeftOpen,
    sidebarRightOpen: prefs.sidebarRightOpen,
    walkthroughActive: walkthroughHistory.length > 0,
    splitOpen,
    setSplitOpen,
    setPerspective,
    onAddGroup: () => {
      setViewMode('canvas');
      const grp = addGroupNode();
      showToast(`已新建分组框 ${grp.data.shortId}（可将节点拖入自动归组）`);
    },
    onAddCanvas: () => {
      setViewMode('canvas');
      addCanvas();
    },
    onAutoLayout: handleAutoLayout,
    onFitView: () => {
      setViewMode('canvas');
      fitView({ padding: 0.16, duration: 280 });
    },
    onSelectAll: handleSelectAllNodes,
    onDuplicateSelection: () => handleDuplicateSelection(),
    onToggleMiniMap: handleToggleMiniMap,
    onExpandRightDrawer: () => {
      if (!prefs.sidebarRightOpen) updatePrefs({ sidebarRightOpen: true });
      handleToggleRightWidth();
    },
    onToggleLeftSidebar: handleToggleLeftSidebar,
    onToggleRightSidebar: handleToggleRightSidebar,
    onExportMarkdown: () => void handleExportMarkdown(),
    onOpenImportModal: handleOpenImportModal,
    onSaveProject: () => void handleSaveProject(),
    onSelectFolder: () => void handleSelectFolder(),
    onOpenExplorer: sub => void handleOpenExplorer(sub),
    onOpenSnapshots: handleOpenSnapshots,
    onToggleWalkthrough: handleToggleWalkthrough,
    onOpenSettings: tab => {
      setSettingsInitialTab(tab);
      setSettingsOpen(true);
    },
    onOpenAiSettings: () => setAiSettingsOpen(true),
    showToast
  });

  const handleNodeCreated = useCallback(
    (nodeId: string) => {
      setRightPanelTab('inspector');
      if (!prefs.sidebarRightOpen) {
        updatePrefs({ sidebarRightOpen: true });
      }
      setFocusTitleNodeId(nodeId);
    },
    [prefs.sidebarRightOpen, updatePrefs]
  );

  const handleRequestResetTemplate = useCallback(
    (tpl: ProjectTemplateId, label: string) => {
      setConfirmState({
        title: `确认切换至「${label}」？`,
        message: '此操作会用所选初始模版替换当前工作区画布与节点。\n如误操作，可随时按 Ctrl+Z 一步撤回。',
        confirmLabel: '确认切换模版',
        danger: true,
        onConfirm: () => {
          setConfirmState(null);
          resetFromTemplate(tpl);
          setViewMode('canvas');
          window.setTimeout(() => fitView({ padding: 0.16, duration: 280 }), 50);
          showToast(`已切换至「${label}」（可 Ctrl+Z 撤销）`);
        }
      });
    },
    [fitView, resetFromTemplate, showToast]
  );

  const handleRequestDeleteCanvas = useCallback(
    (canvasId: string, canvasName: string) => {
      setConfirmState({
        title: `确认删除画布「${canvasName}」？`,
        message: '该画布内的全部节点与连线将被移除（不会删除本地磁盘已有导出文件）。\n如误删，可按 Ctrl+Z 一步撤回。',
        confirmLabel: '确认删除画布',
        danger: true,
        onConfirm: () => {
          setConfirmState(null);
          deleteCanvas(canvasId);
          showToast(`已删除画布「${canvasName}」（可 Ctrl+Z 撤销）`);
        }
      });
    },
    [deleteCanvas, showToast]
  );

  const handleCanvasDragOver = useCallback((e: React.DragEvent<HTMLElement>) => {
    const types = Array.from(e.dataTransfer.types);
    if (types.includes(KOKA_DND_MIME) || types.includes('text/plain')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  }, []);

  const handleCanvasDrop = useCallback(
    (e: React.DragEvent<HTMLElement>) => {
      const raw = e.dataTransfer.getData(KOKA_DND_MIME) || e.dataTransfer.getData('text/plain');
      if (!raw) return;
      let payload: SidebarDragPayload | null = null;
      try {
        const parsed = JSON.parse(raw) as SidebarDragPayload;
        if (parsed && (parsed.kind === 'group' || parsed.kind === 'template' || parsed.kind === 'custom')) {
          payload = parsed;
        }
      } catch {
        return;
      }
      if (!payload) return;
      e.preventDefault();
      const rawPos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const snapped = {
        x: Math.round(rawPos.x / 16) * 16,
        y: Math.round(rawPos.y / 16) * 16
      };
      if (payload.kind === 'group') {
        const grp = addGroupNode(snapped);
        handleNodeCreated(grp.id);
        showToast(`已放置分组框 ${grp.data.shortId}`);
      } else if (payload.kind === 'template') {
        const created = addNodeFromTemplate(payload.id, snapped);
        handleNodeCreated(created.id);
        showToast(`已放置节点 ${created.data.shortId}`);
      } else if (payload.kind === 'custom') {
        const created = addNodeFromCustomTemplate(payload.id, snapped);
        if (created) {
          handleNodeCreated(created.id);
          showToast(`已放置自定义节点 ${created.data.shortId}`);
        }
      }
    },
    [addGroupNode, addNodeFromCustomTemplate, addNodeFromTemplate, handleNodeCreated, screenToFlowPosition, showToast]
  );

  const handleCommitEdgeQuickEdit = useCallback(() => {
    if (!edgeQuickEdit) return;
    pushHistory();
    updateEdge(edgeQuickEdit.edgeId, { label: edgeQuickEdit.draftLabel.trim() });
    setEdgeQuickEdit(null);
  }, [edgeQuickEdit, pushHistory, updateEdge]);

  useEffect(() => {
    setFocusedBlockId(null);
  }, [selectedNodeId, project.activeCanvasId]);

  const canvasNodeContextValue = useMemo(
    () => ({
      openTableModal: handleOpenTableModal,
      openMarkdownModal: handleFocusMarkdownInDrawer,
      focusNode,
      jumpToCanvasNode,
      jumpToShortId,
      requestDeleteNode: handleRequestDeleteNode,
      perspective,
      traceNodeId: traceResult?.rootId ?? null,
      traceUpstream: traceResult?.upstreamNodes ?? EMPTY_SET,
      traceDownstream: traceResult?.downstreamNodes ?? EMPTY_SET,
      walkthroughNodeId: walkthroughCurrentId
    }),
    [
      focusNode,
      handleFocusMarkdownInDrawer,
      handleOpenTableModal,
      handleRequestDeleteNode,
      jumpToCanvasNode,
      jumpToShortId,
      perspective,
      traceResult,
      walkthroughCurrentId
    ]
  );

  return (
    <CanvasNodeContext.Provider value={canvasNodeContextValue}>
      <div className="h-screen w-screen flex flex-col bg-slate-100 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100">
        <TopToolbar
          viewMode={viewMode}
          onChangeViewMode={setViewMode}
          rightPanelTab={rightPanelTab}
          onToggleAssistant={() => setRightPanelTab(prev => (prev === 'assistant' ? 'inspector' : 'assistant'))}
          onSelectFolder={handleSelectFolder}
          recentProjects={recentProjects}
          onSwitchRecentProject={dir => void handleSwitchRecentProject(dir)}
          onRemoveRecentProject={dir => void handleRemoveRecentProject(dir)}
          onOpenExplorer={sub => void handleOpenExplorer(sub)}
          onSaveProject={handleSaveProject}
          onImportMarkdown={handleOpenImportModal}
          onExportMarkdown={handleExportMarkdown}
          onOpenSearch={() => setSearchOpen(true)}
          onAutoLayout={handleAutoLayout}
          onOpenSnapshots={handleOpenSnapshots}
          onRequestResetTemplate={handleRequestResetTemplate}
          onOpenSettings={() => {
            setSettingsInitialTab('general');
            setSettingsOpen(true);
          }}
        />

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {viewMode === 'table' ? (
            <GlobalTableView
              onJumpToNode={jumpToCanvasNode}
              onOpenTableModal={(canvasId, nodeId, blockId) =>
                setTableModalState({ canvasId, nodeId, blockId })
              }
            />
          ) : (
            <>
              {prefs.sidebarLeftOpen ? (
                <SidebarTree
                  onCollapse={handleToggleLeftSidebar}
                  onRequestDeleteCanvas={handleRequestDeleteCanvas}
                  onNodeCreated={handleNodeCreated}
                />
              ) : (
                <button
                  type="button"
                  onClick={handleToggleLeftSidebar}
                  title="展开左侧栏 (Ctrl+B)"
                  className="w-7 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] hover:bg-indigo-500/10 flex flex-col items-center justify-center text-slate-400 hover:text-indigo-400"
                >
                  <PanelLeftOpen className="w-3.5 h-3.5" />
                </button>
              )}

              <main
                ref={canvasRef}
                onDragOver={handleCanvasDragOver}
                onDrop={handleCanvasDrop}
                className="flex-1 relative min-w-0"
              >
                <ReviewToolbar
                  perspective={perspective}
                  onChangePerspective={setPerspective}
                  traceActive={Boolean(traceResult)}
                  canTrace={Boolean(selectedNodeId)}
                  onToggleTrace={handleToggleTrace}
                  walkthroughActive={walkthroughHistory.length > 0}
                  onToggleWalkthrough={handleToggleWalkthrough}
                  splitOpen={splitOpen}
                  canSplit={project.canvases.length > 1}
                  onToggleSplit={() => setSplitOpen(prev => !prev)}
                />

                {/* Box-select / Pan quick mode toggle */}
                <button
                  type="button"
                  onClick={() => setBoxSelectMode(prev => !prev)}
                  aria-label="切换框选与平移模式"
                  title={
                    boxSelectMode
                      ? '当前：左键拖拽框选多节点（中键/右键平移画布），点击切回平移模式'
                      : '当前：左键平移画布（按住 Shift+左键可框选，Ctrl+点击可多选），点击切换为左键直接框选'
                  }
                  className={`absolute top-3 right-3 z-20 px-2.5 py-1.5 rounded-full text-[11px] border shadow-sm backdrop-blur flex items-center gap-1.5 transition-colors ${
                    boxSelectMode
                      ? 'bg-indigo-600 text-white border-indigo-500 font-semibold'
                      : 'bg-white/90 dark:bg-[#161b22]/90 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-500/50'
                  }`}
                >
                  {boxSelectMode ? (
                    <>
                      <BoxSelect className="w-3.5 h-3.5 shrink-0" />
                      <span>框选模式</span>
                    </>
                  ) : (
                    <>
                      <Hand className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="hidden sm:inline">平移（Shift 框选）</span>
                    </>
                  )}
                </button>

                {/* Floating Multi-Selection Alignment & Distribution Toolbar */}
                <MultiSelectToolbar
                  selectedCount={selectedNodes.length}
                  topLevelCount={topLevelMovableCount}
                  regularNodeCount={regularSelectedNodes.length}
                  allLocked={allRegularLocked}
                  onAlign={handleAlignSelection}
                  onDistribute={handleDistributeSelection}
                  onWrapGroup={handleWrapSelectionInGroup}
                  onBatchStatus={handleBatchStatusForSelection}
                  onBatchToggleLock={handleBatchToggleLockForSelection}
                  onCopy={() => handleCopySelection(selectedNodeIds)}
                  onDuplicate={() => handleDuplicateSelection(selectedNodeIds)}
                  onDelete={() => handleBatchDeleteNodes(selectedNodeIds)}
                  onClearSelection={clearNodeSelection}
                />

                <ReactFlow
                  nodes={activeCanvas?.nodes ?? []}
                  edges={displayEdges}
                  nodeTypes={nodeTypes}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={handleConnect}
                  onConnectStart={handleConnectStart}
                  onConnectEnd={handleConnectEnd}
                  onNodeDragStop={handleNodeDragStop}
                  onNodeClick={(_e, node) => {
                    setQuickAddMenu(null);
                    setContextMenu(null);
                    setSelectedNodeId(node.id);
                  }}
                  onEdgeClick={(_e, edge) => {
                    setQuickAddMenu(null);
                    setContextMenu(null);
                    setEdgeQuickEdit(null);
                    setSelectedEdgeId(edge.id);
                  }}
                  onEdgeDoubleClick={(e, edge) => {
                    e.stopPropagation();
                    setQuickAddMenu(null);
                    setContextMenu(null);
                    setSelectedEdgeId(edge.id);
                    setEdgeQuickEdit({
                      edgeId: edge.id,
                      screenX: Math.min(e.clientX, Math.max(16, window.innerWidth - 290)),
                      screenY: Math.min(e.clientY, Math.max(64, window.innerHeight - 170)),
                      draftLabel: String(edge.label ?? '')
                    });
                  }}
                  onPaneClick={() => {
                    setQuickAddMenu(null);
                    setContextMenu(null);
                    setEdgeQuickEdit(null);
                    setSelectedNodeId(null);
                    setSelectedEdgeId(null);
                  }}
                  onPaneContextMenu={e => {
                    e.preventDefault();
                    setQuickAddMenu(null);
                    setContextMenu({
                      kind: 'pane',
                      screenX: e.clientX,
                      screenY: e.clientY,
                      flowPos: screenToFlowPosition({ x: e.clientX, y: e.clientY })
                    });
                  }}
                  onNodeContextMenu={(e, node) => {
                    e.preventDefault();
                    setQuickAddMenu(null);
                    setSelectedNodeId(node.id);
                    setContextMenu({
                      kind: 'node',
                      screenX: e.clientX,
                      screenY: e.clientY,
                      node
                    });
                  }}
                  onEdgeContextMenu={(e, edge) => {
                    e.preventDefault();
                    setQuickAddMenu(null);
                    setSelectedEdgeId(edge.id);
                    setContextMenu({
                      kind: 'edge',
                      screenX: e.clientX,
                      screenY: e.clientY,
                      edge
                    });
                  }}
                  selectionOnDrag={boxSelectMode}
                  selectionMode={SelectionMode.Partial}
                  panOnDrag={boxSelectMode ? [1, 2] : true}
                  selectionKeyCode="Shift"
                  multiSelectionKeyCode={['Control', 'Meta', 'Shift']}
                  deleteKeyCode={null}
                  fitView
                  fitViewOptions={{ padding: 0.16, maxZoom: 1 }}
                  minZoom={0.18}
                  maxZoom={2}
                  colorMode={theme}
                  snapToGrid
                  snapGrid={[16, 16]}
                >
                  <Background gap={20} size={1} />
                  <Controls />
                  {miniMapVisible && (
                    <MiniMap
                      pannable
                      zoomable
                      style={{ width: 176, height: 118 }}
                      nodeColor={n => {
                        const nd = n.data as {
                          category?: keyof typeof NODE_TYPE_META;
                          isGroup?: boolean;
                          groupColor?: string;
                        };
                        if (nd?.isGroup) return nd.groupColor ?? '#6366f1';
                        const cat = nd?.category;
                        return cat ? NODE_TYPE_META[cat]?.color ?? '#6366f1' : '#6366f1';
                      }}
                    />
                  )}
                </ReactFlow>

                {miniMapVisible ? (
                  <button
                    type="button"
                    onClick={handleToggleMiniMap}
                    aria-label="隐藏小地图"
                    title="隐藏右下角小地图"
                    className="absolute bottom-[136px] right-[15px] z-20 px-2 py-0.5 rounded-md bg-white/90 dark:bg-[#161b22]/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10px] text-slate-500 dark:text-slate-300 shadow flex items-center gap-1 backdrop-blur"
                  >
                    <EyeOff className="w-3 h-3" />
                    <span>隐藏小地图</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleToggleMiniMap}
                    aria-label="展开小地图"
                    title={
                      isCanvasNarrowForMiniMap
                        ? '画布空间较窄已自动隐藏小地图（点击可临时展开）'
                        : '展开右下角小地图'
                    }
                    className="absolute bottom-3 right-3 z-20 px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-[#161b22]/90 hover:border-indigo-500/60 border border-slate-300 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 shadow-lg flex items-center gap-1.5 backdrop-blur transition-colors"
                  >
                    <MapIcon className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                    <span>{isCanvasNarrowForMiniMap ? '小地图(已适配隐藏)' : '小地图'}</span>
                  </button>
                )}

                {walkthroughHistory.length === 0 && (
                  <PinnedCardsOverlay
                    project={project}
                    pinned={pinnedRefs}
                    onUnpin={(canvasId, nodeId) =>
                      setPinnedRefs(prev => prev.filter(p => !(p.canvasId === canvasId && p.nodeId === nodeId)))
                    }
                    onJump={jumpToCanvasNode}
                  />
                )}

                {walkthroughHistory.length > 0 && activeCanvas && (
                  <WalkthroughOverlay
                    activeCanvas={activeCanvas}
                    allCanvases={project.canvases}
                    historyIds={walkthroughHistory}
                    onStepTo={handleWalkthroughStep}
                    onStepBack={handleWalkthroughBack}
                    onJumpCrossCanvas={jumpToCanvasNode}
                    onExit={() => setWalkthroughHistory([])}
                  />
                )}

                {edgeQuickEdit && (
                  <EdgeQuickEditPopover
                    state={edgeQuickEdit}
                    onChangeLabel={lbl => setEdgeQuickEdit(prev => (prev ? { ...prev, draftLabel: lbl } : null))}
                    onCommit={handleCommitEdgeQuickEdit}
                    onApplyTemplate={(tplId, tplLabel) => {
                      pushHistory();
                      updateEdge(edgeQuickEdit.edgeId, { templateId: tplId });
                      setEdgeQuickEdit(prev => (prev ? { ...prev, draftLabel: tplLabel } : null));
                    }}
                    onClose={() => setEdgeQuickEdit(null)}
                  />
                )}

                {quickAddMenu && (
                  <QuickAddConnectMenu
                    menu={quickAddMenu}
                    onPickTemplate={tplId => {
                      const pos = {
                        x: Math.round(quickAddMenu.flowPos.x / 16) * 16,
                        y: Math.round((quickAddMenu.flowPos.y - 40) / 16) * 16
                      };
                      addNodeAndConnect(tplId, pos, quickAddMenu.origin);
                      setQuickAddMenu(null);
                    }}
                    onClose={() => setQuickAddMenu(null)}
                  />
                )}
              </main>

              {splitOpen && project.canvases.length > 1 && (
                <SplitCanvasPane
                  project={project}
                  splitCanvasId={splitCanvasId}
                  onChangeSplitCanvas={setSplitCanvasId}
                  onJumpToNode={jumpToCanvasNode}
                  onClose={() => setSplitOpen(false)}
                />
              )}

              {prefs.sidebarRightOpen ? (
                <section
                  style={{ width: clampedRightWidth }}
                  className="relative shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] flex flex-col min-h-0"
                >
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="拖动调整右侧写作抽屉宽度"
                    title="左右拖动自由拉宽/缩小侧栏（最高 82% 视口宽，双击恢复 380px）"
                    onMouseDown={handleStartResizeRightDrawer}
                    onDoubleClick={() => updatePrefs({ sidebarRightWidth: standardRightWidth })}
                    className={`group absolute inset-y-0 -left-1.5 w-3 z-30 cursor-col-resize flex items-center justify-center ${
                      rightDragWidth !== null ? 'bg-indigo-500/20' : 'hover:bg-indigo-500/15'
                    } transition-colors`}
                  >
                    <div
                      className={`w-0.5 h-full transition-colors ${
                        rightDragWidth !== null ? 'bg-indigo-500' : 'bg-transparent group-hover:bg-indigo-500/70'
                      }`}
                    />
                    <div
                      className={`absolute flex items-center justify-center w-3.5 h-11 rounded-full border shadow-sm transition-all ${
                        rightDragWidth !== null
                          ? 'bg-indigo-600 border-indigo-400 text-white scale-105'
                          : 'bg-white/95 dark:bg-[#1f2630] border-slate-300 dark:border-slate-600 text-slate-400 group-hover:border-indigo-400 group-hover:text-indigo-400'
                      }`}
                    >
                      <GripVertical className="w-3 h-3" />
                    </div>
                    {rightDragWidth !== null && (
                      <div className="pointer-events-none absolute -left-24 px-2 py-0.5 rounded-md bg-slate-900/95 text-indigo-300 border border-indigo-500/50 text-[10px] font-mono whitespace-nowrap shadow-lg">
                        {clampedRightWidth}px · {Math.round((clampedRightWidth / Math.max(1, viewportWidth)) * 100)}%
                      </div>
                    )}
                  </div>
                  <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                    <div className="flex items-stretch border-b border-slate-200 dark:border-slate-800 text-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => setRightPanelTab('inspector')}
                        className={`flex-1 py-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                          rightPanelTab === 'inspector'
                            ? 'border-indigo-500 text-indigo-500 dark:text-indigo-300 font-semibold'
                            : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        属性检查
                      </button>
                      <button
                        type="button"
                        onClick={() => setRightPanelTab('assistant')}
                        className={`flex-1 py-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                          rightPanelTab === 'assistant'
                            ? 'border-indigo-500 text-indigo-500 dark:text-indigo-300 font-semibold'
                            : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                        }`}
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        智能助手
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleRightWidth}
                        title={
                          rightDrawerMode === 'standard'
                            ? '展开宽栏写作模式（48% 宽，可继续拖左边缘至 82%）'
                            : rightDrawerMode === 'wide'
                              ? '放大写作侧栏（72% 宽，同时保留左侧画布视野）'
                              : '还原标准侧栏宽度 (380px)'
                        }
                        aria-label={
                          rightDrawerMode === 'standard'
                            ? '展开宽栏写作抽屉'
                            : rightDrawerMode === 'wide'
                              ? '放大写作侧栏'
                              : '切回标准宽度'
                        }
                        className={`px-2 border-b-2 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 text-[11px] whitespace-nowrap shrink-0 ${
                          rightDrawerMode !== 'standard'
                            ? 'text-indigo-500 dark:text-indigo-400 font-medium'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {rightDrawerMode === 'standard' ? (
                          <>
                            <ChevronsLeftRight className="w-3.5 h-3.5" />
                            <span>加宽</span>
                          </>
                        ) : rightDrawerMode === 'wide' ? (
                          <>
                            <Maximize2 className="w-3 h-3" />
                            <span>放大</span>
                          </>
                        ) : (
                          <>
                            <Minimize2 className="w-3 h-3" />
                            <span>还原</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleRightSidebar}
                        title="收起右侧栏 (Ctrl+\)"
                        className="px-2 border-b-2 border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <PanelRightClose className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {rightPanelTab === 'inspector' ? (
                      <InspectorPanel
                        onOpenTableModal={(nodeId, blockId) =>
                          setTableModalState({ canvasId: project.activeCanvasId, nodeId, blockId })
                        }
                        onOpenMarkdownModal={(nodeId, blockId) =>
                          setMarkdownModalState({ canvasId: project.activeCanvasId, nodeId, blockId })
                        }
                        onFocusNode={focusNode}
                        onJumpToCanvasNode={jumpToCanvasNode}
                        onJumpToShortId={jumpToShortId}
                        onTogglePin={handleTogglePin}
                        onRequestDeleteNode={handleRequestDeleteNode}
                        focusedBlockId={focusedBlockId}
                        focusTitleNodeId={focusTitleNodeId}
                        onConsumedTitleFocus={() => setFocusTitleNodeId(null)}
                        isWideDrawer={rightDrawerMode !== 'standard'}
                        isPinned={isSelectedPinned}
                        onNotify={showToast}
                      />
                    ) : (
                      <AssistantPanel
                        settings={aiSettings}
                        projectDir={projectDir}
                        bridgeActive={bridgeActive}
                        agentBridgeEnabled={prefs.agentBridgeEnabled}
                        onOpenSettings={() => setAiSettingsOpen(true)}
                        onOpenAgentSettings={() => {
                          setSettingsInitialTab('agent');
                          setSettingsOpen(true);
                        }}
                        onExportTaskPrompt={handleExportTaskPrompt}
                        onJumpToIssue={handleJumpToIssue}
                        onNotify={showToast}
                      />
                    )}
                  </div>
                </section>
              ) : (
                <button
                  type="button"
                  onClick={handleToggleRightSidebar}
                  title="展开右侧栏 (Ctrl+\)"
                  className="w-7 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] hover:bg-indigo-500/10 flex flex-col items-center justify-center text-slate-400 hover:text-indigo-400"
                >
                  <PanelRightOpen className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>

        <StatusBar
          project={project}
          issues={lintIssues}
          autoSaveEnabled={autoSaveEnabled}
          lastSavedAt={lastSavedAt}
          agentBridgeActive={bridgeActive}
          lastAgentSyncAt={lastAgentSyncAt}
          onOpenAgentSettings={() => {
            setSettingsInitialTab('agent');
            setSettingsOpen(true);
          }}
          onToggleAutoSave={handleToggleAutoSave}
          onJumpToIssue={handleJumpToIssue}
        />

        {contextMenu && (
          <ContextMenu
            target={contextMenu}
            isPinned={
              contextMenu.kind === 'node' &&
              pinnedRefs.some(p => p.canvasId === project.activeCanvasId && p.nodeId === contextMenu.node.id)
            }
            canPasteNodes={hasNodeClipboard}
            onClose={() => setContextMenu(null)}
            onAddNode={(tplId, pos) => {
              const snapped = { x: Math.round(pos.x / 16) * 16, y: Math.round(pos.y / 16) * 16 };
              addNodeFromTemplate(tplId, snapped);
            }}
            onAddGroup={pos => {
              const snapped = { x: Math.round(pos.x / 16) * 16, y: Math.round(pos.y / 16) * 16 };
              const grp = addGroupNode(snapped);
              showToast(`已新建分组框 ${grp.data.shortId}（拖入节点即可归组）`);
            }}
            onPasteNodesAt={pos => {
              handlePasteInternalNodes(pos);
            }}
            onSelectAll={handleSelectAllNodes}
            onCopyNode={nodeId => handleCopySelection([nodeId])}
            onDuplicateNode={nodeId => handleDuplicateSelection([nodeId])}
            onWrapInGroup={nodeId => {
              const grp = wrapNodesInGroup([nodeId]);
              if (grp) showToast(`已套入分组框「${grp.data.title}」（可 Ctrl+Z 撤销）`);
            }}
            onDetachFromGroup={nodeId => {
              if (assignNodeToGroup(nodeId, null)) {
                showToast('已将节点移出分组（可 Ctrl+Z 撤销）');
              }
            }}
            onFitGroup={groupId => {
              fitGroupToChildren(groupId);
              showToast('已自适应收紧分组边框（可 Ctrl+Z 撤销）');
            }}
            onUngroup={groupId => {
              ungroupNode(groupId);
              showToast('已解散分组框并保留全部节点（可 Ctrl+Z 撤销）');
            }}
            onAutoLayout={handleAutoLayout}
            onFitView={() => fitView({ padding: 0.16, duration: 260 })}
            onAddCanvas={() => addCanvas()}
            onInspectNode={nodeId => {
              setSelectedNodeId(nodeId);
              setRightPanelTab('inspector');
              if (!prefs.sidebarRightOpen) updatePrefs({ sidebarRightOpen: true });
            }}
            onCopyShortId={shortId => {
              void navigator.clipboard?.writeText(`@${shortId}`);
              showToast(`已复制引用 @${shortId}`);
            }}
            onToggleLock={(nodeId, locked) => {
              updateNodeMeta(nodeId, { locked });
              showToast(locked ? '已锁定为红线规格' : '已解除红线锁定');
            }}
            onTogglePin={nodeId => handleTogglePin(project.activeCanvasId, nodeId)}
            onTraceNode={nodeId => {
              setSelectedNodeId(nodeId);
              setTraceRootId(nodeId);
              showToast('已高亮上下游影响链（按 Esc 清除）');
            }}
            onResetNodeSize={nodeId => {
              resetNodeSize(nodeId);
              showToast('已恢复节点默认尺寸（可 Ctrl+Z 撤销）');
            }}
            onDeleteNode={handleRequestDeleteNode}
            onFocusNode={focusNode}
            onUpdateEdgeTemplate={(edgeId, templateId) => updateEdge(edgeId, { templateId })}
            onDeleteEdge={edgeId => {
              deleteEdge(edgeId);
              showToast('已删除连线（可 Ctrl+Z 撤销）');
            }}
          />
        )}

        {settingsOpen && (
          <SettingsModal
            initialTab={settingsInitialTab}
            theme={theme}
            autoSaveEnabled={autoSaveEnabled}
            prefs={prefs}
            projectDir={projectDir}
            bridgeActive={bridgeActive}
            lastAgentSyncAt={lastAgentSyncAt}
            aiSettings={aiSettings}
            onChangeTheme={t => useProjectStore.getState().setTheme(t)}
            onToggleAutoSave={handleToggleAutoSave}
            onUpdatePrefs={updatePrefs}
            onOpenAiSettings={() => setAiSettingsOpen(true)}
            onOpenSnapshots={handleOpenSnapshots}
            onReinitBridge={handleReinitBridge}
            onQuitApp={fsAdapter.isDesktop() ? handleQuitApp : undefined}
            onNotify={showToast}
            onClose={() => setSettingsOpen(false)}
          />
        )}

        {aiSettingsOpen && (
          <AiSettingsModal
            initialSettings={aiSettings}
            onSave={handleSaveAiSettings}
            onClose={() => setAiSettingsOpen(false)}
          />
        )}

        {importModalOpen && (
          <ImportMarkdownModal
            pasteText={importPasteText}
            plan={importPlan}
            onChangePasteText={setImportPasteText}
            onPickFiles={handlePickMarkdownFiles}
            onParsePaste={handleParsePastedMarkdown}
            onConfirm={handleConfirmImport}
            onClose={() => setImportModalOpen(false)}
          />
        )}

        {activeTableInfo && (
          <TableModal
            block={activeTableInfo.block}
            nodeTitle={activeTableInfo.node.data.title}
            locked={Boolean(activeTableInfo.node.data.locked)}
            project={project}
            projectDir={projectDir}
            onSave={patch =>
              handleSaveBlockWithUndo(activeTableInfo.canvasId, activeTableInfo.node.id, activeTableInfo.block.id, patch)
            }
            onClose={() => setTableModalState(null)}
          />
        )}

        {activeMarkdownInfo && (
          <MarkdownModal
            block={activeMarkdownInfo.block}
            nodeTitle={activeMarkdownInfo.node.data.title}
            locked={Boolean(activeMarkdownInfo.node.data.locked)}
            project={project}
            onSave={patch =>
              handleSaveBlockWithUndo(
                activeMarkdownInfo.canvasId,
                activeMarkdownInfo.node.id,
                activeMarkdownInfo.block.id,
                patch
              )
            }
            onJumpToShortId={shortId => {
              setMarkdownModalState(null);
              jumpToShortId(shortId);
            }}
            onClose={() => setMarkdownModalState(null)}
          />
        )}

        {searchOpen && (
          <CommandPaletteModal
            query={searchQuery}
            commands={paletteCommands}
            nodes={paletteNodes}
            onChangeQuery={setSearchQuery}
            onSelectNode={item => {
              setSearchOpen(false);
              setSearchQuery('');
              jumpToCanvasNode(item.canvasId, item.nodeId);
            }}
            onClose={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
          />
        )}

        {snapshotsOpen && (
          <SnapshotsModal
            isReady={fsAdapter.isDesktop() && Boolean(projectDir)}
            label={snapshotLabel}
            snapshots={snapshots}
            onChangeLabel={setSnapshotLabel}
            onCreate={handleCreateSnapshot}
            onRestore={handleRestoreSnapshot}
            onClose={() => setSnapshotsOpen(false)}
          />
        )}

        {exportPreview && (
          <ExportPreviewModal
            files={exportPreview.files}
            activeFile={exportPreview.activeFile}
            summary={exportPreview.summary}
            onSelectFile={fname => setExportPreview({ ...exportPreview, activeFile: fname })}
            onClose={() => setExportPreview(null)}
          />
        )}

        {confirmState && (
          <ConfirmDialog
            title={confirmState.title}
            message={confirmState.message}
            confirmLabel={confirmState.confirmLabel}
            danger={confirmState.danger}
            onConfirm={confirmState.onConfirm}
            onCancel={() => setConfirmState(null)}
          />
        )}

        {toast && (
          <div className="fixed bottom-9 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold shadow-xl">
            {toast}
          </div>
        )}
      </div>
    </CanvasNodeContext.Provider>
  );
};

export default function App() {
  return (
    <ReactFlowProvider>
      <CanvasWorkspace />
    </ReactFlowProvider>
  );
}
