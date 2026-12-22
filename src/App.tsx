import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeTypes,
  type OnConnectStartParams
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  ChevronsLeftRight,
  GripVertical,
  Maximize2,
  Minimize2,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  SlidersHorizontal,
  Wand2,
  X
} from 'lucide-react';
import { CanvasNode, CanvasNodeContext } from './components/CanvasNode';
import { SidebarTree } from './components/SidebarTree';
import { InspectorPanel } from './components/InspectorPanel';
import { AssistantPanel } from './components/AssistantPanel';
import { AiSettingsModal } from './components/AiSettingsModal';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { ContextMenu, type ContextMenuTarget } from './components/ContextMenu';
import { TopToolbar } from './components/TopToolbar';
import { GlobalTableView } from './components/GlobalTableView';
import { TableModal } from './components/TableModal';
import { MarkdownModal } from './components/MarkdownModal';
import {
  ExportPreviewModal,
  ImportMarkdownModal,
  SearchModal,
  SnapshotsModal
} from './components/CanvasModals';
import {
  PinnedCardsOverlay,
  ReviewToolbar,
  SplitCanvasPane,
  StatusBar,
  WalkthroughOverlay
} from './components/ReviewOverlays';
import { useProjectStore, type ConnectOrigin } from './store/useProjectStore';
import { fsAdapter } from './adapters/fsAdapter';
import { buildAgentExportPackage } from './utils/markdownExporter';
import {
  applyMarkdownImport,
  buildMarkdownImportPlan,
  type MarkdownImportPlan
} from './utils/markdownImporter';
import { computeTraceSets, findReferencingPortals, matchesPerspective, type PerspectiveFilter } from './utils/graphAnalysis';
import { buildTaskPromptPackage, lintProject, type LintIssue, type TaskPromptMode } from './services/canvasAgent';
import { AGENT_BRIDGE_PROTOCOL_MD } from './services/agentBridge';
import { loadRecoveryDraft, useAutoSave } from './hooks/useAutoSave';
import { useAppSettings } from './hooks/useAppSettings';
import { useAgentBridge } from './hooks/useAgentBridge';
import { useCanvasPaste } from './hooks/useCanvasPaste';
import { useCanvasShortcuts } from './hooks/useCanvasShortcuts';
import {
  DEFAULT_AI_SETTINGS,
  loadAiSettings,
  saveAiSettings,
  type AiSettings
} from './services/aiClient';
import { NODE_TEMPLATES } from './templates/starterTemplates';
import { NODE_TYPE_META, type GameEdge, type MarkdownBlock, type SnapshotMeta, type TableBlock } from './types/schema';

const nodeTypes: NodeTypes = {
  gameNode: CanvasNode
};

const EMPTY_SET = new Set<string>();

interface QuickAddMenuState {
  screenX: number;
  screenY: number;
  flowPos: { x: number; y: number };
  origin: ConnectOrigin;
}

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
    setProjectDir,
    loadProjectData,
    markSaved,
    addCanvas,
    addNodeFromTemplate,
    addNodeAndConnect,
    addNodeWithBlock,
    updateNodeMeta,
    updateEdge,
    deleteNode,
    resetNodeSize,
    deleteEdge,
    applyAutoLayout,
    updateBlock,
    saveExportSnapshot,
    setCustomTemplates,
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

  const [tableModalState, setTableModalState] = useState<{ canvasId: string; nodeId: string; blockId: string } | null>(null);
  const [markdownModalState, setMarkdownModalState] = useState<{ canvasId: string; nodeId: string; blockId: string } | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [rightDragWidth, setRightDragWidth] = useState<number | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const [viewMode, setViewMode] = useState<'canvas' | 'table'>('canvas');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickAddMenu, setQuickAddMenu] = useState<QuickAddMenuState | null>(null);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [rightPanelTab, setRightPanelTab] = useState<'inspector' | 'assistant'>('inspector');
  const [aiSettings, setAiSettings] = useState<AiSettings>(DEFAULT_AI_SETTINGS);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('general');
  const [contextMenu, setContextMenu] = useState<ContextMenuTarget | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importPasteText, setImportPasteText] = useState('');
  const [importPlan, setImportPlan] = useState<MarkdownImportPlan | null>(null);
  const [exportPreview, setExportPreview] = useState<{
    files: Record<string, string>;
    activeFile: string;
    summary: string;
  } | null>(null);

  // Review & Walkthrough states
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

  const activeCanvas = useMemo(
    () => project.canvases.find(c => c.id === project.activeCanvasId) ?? project.canvases[0],
    [project]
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
        src && dst && matchesPerspective(src.data.category, perspective) && matchesPerspective(dst.data.category, perspective);
      return {
        ...edge,
        style: {
          ...edge.style,
          opacity: bothVisible ? 1 : 0.16
        }
      };
    });
  }, [activeCanvas, perspective, traceResult]);

  // Initial load
  useEffect(() => {
    let cancelled = false;
    loadAiSettings().then(s => {
      if (!cancelled) setAiSettings(s);
    });
    fsAdapter.loadCustomTemplates().then(list => {
      if (!cancelled) setCustomTemplates(list);
    });
    (async () => {
      if (fsAdapter.isDesktop()) {
        const lastDir = await fsAdapter.getLastProjectDir();
        if (lastDir && !cancelled) {
          setProjectDir(lastDir);
          try {
            const saved = await fsAdapter.loadProject(lastDir);
            if (saved && saved.canvases?.length && !cancelled) {
              loadProjectData(saved, lastDir);
              showToast(`已恢复上次项目：${lastDir}`);
            }
          } catch (err) {
            if (!cancelled) showToast(`读取上次项目失败：${String(err)}`);
          }
        } else if (!cancelled) {
          const draft = loadRecoveryDraft();
          if (draft) {
            loadProjectData(draft, null);
            showToast('已恢复上次未绑定目录的自动草稿');
          }
        }
      } else {
        const saved = await fsAdapter.loadProject(null);
        if (saved && saved.canvases?.length && !cancelled) {
          loadProjectData(saved, null);
        }
      }
      if (!cancelled) {
        markHydrated();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadProjectData, markHydrated, setCustomTemplates, setProjectDir, showToast]);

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

  const handleSelectFolder = useCallback(async () => {
    if (!fsAdapter.isDesktop()) {
      showToast('当前为浏览器预览模式，使用 npm run tauri:dev 启动桌面版即可选择本地目录');
      return;
    }
    try {
      const dir = await fsAdapter.selectProjectDirectory();
      if (!dir) return;
      setProjectDir(dir);
      const existing = await fsAdapter.loadProject(dir);
      if (existing && existing.canvases?.length) {
        loadProjectData(existing, dir);
        showToast(`已打开项目：${dir}`);
      } else {
        await fsAdapter.saveProject(dir, useProjectStore.getState().project);
        markSaved();
        showToast(`已绑定并初始化新项目目录：${dir}`);
      }
    } catch (err) {
      showToast(`打开目录失败：${String(err)}`);
    }
  }, [loadProjectData, markSaved, setProjectDir, showToast]);

  const handleSaveProject = useCallback(async () => {
    try {
      let dir = projectDir;
      if (fsAdapter.isDesktop() && !dir) {
        dir = await fsAdapter.selectProjectDirectory();
        if (!dir) return;
        setProjectDir(dir);
      }
      const loc = await fsAdapter.saveProject(dir, useProjectStore.getState().project);
      recordSavedNow();
      markSaved();
      showToast(`已保存至 ${loc}`);
    } catch (err) {
      showToast(`保存失败：${String(err)}`);
    }
  }, [markSaved, projectDir, recordSavedNow, setProjectDir, showToast]);

  const handleExportMarkdown = useCallback(async () => {
    try {
      const current = useProjectStore.getState().project;
      const { files, newSnapshot, changedSummary } = buildAgentExportPackage(current);
      const res = await fsAdapter.exportMarkdownPackage(projectDir, files);
      saveExportSnapshot(newSnapshot);
      if (fsAdapter.isDesktop() && projectDir) {
        await fsAdapter.saveProject(projectDir, useProjectStore.getState().project);
        markSaved();
      }
      const summary = `共导出 ${res.count} 个文件（新增 ${changedSummary.added.length} / 修改 ${changedSummary.modified.length} / 删除 ${changedSummary.removed.length}）· ${res.location}`;
      setExportPreview({ files, activeFile: 'INDEX.md', summary });
      showToast('已导出 Markdown 规格包');
    } catch (err) {
      showToast(`导出失败：${String(err)}`);
    }
  }, [markSaved, projectDir, saveExportSnapshot, showToast]);

  const handleOpenImportModal = useCallback(() => {
    setImportPasteText('');
    setImportPlan(null);
    setImportModalOpen(true);
  }, []);

  const handlePickMarkdownFiles = useCallback(async () => {
    try {
      const files = await fsAdapter.pickMarkdownFiles();
      if (!files.length) return;
      const plan = buildMarkdownImportPlan(files, { allowHeadingSplit: true });
      setImportPlan(plan);
      if (plan.parsedNodes.length === 0) {
        showToast('所选文件中未检测到锚点或二级标题段落');
      }
    } catch (err) {
      showToast(`读取 Markdown 失败：${String(err)}`);
    }
  }, [showToast]);

  const handleParsePastedMarkdown = useCallback(() => {
    if (!importPasteText.trim()) {
      showToast('请先粘贴 Markdown 内容');
      return;
    }
    const plan = buildMarkdownImportPlan([{ fileName: 'pasted.md', content: importPasteText }], {
      allowHeadingSplit: true
    });
    setImportPlan(plan);
    if (plan.parsedNodes.length === 0) {
      showToast('未检测到锚点或二级标题段落');
    }
  }, [importPasteText, showToast]);

  const handleConfirmImport = useCallback(() => {
    if (!importPlan) return;
    const res = applyMarkdownImport(importPlan);
    setImportModalOpen(false);
    setImportPlan(null);
    setImportPasteText('');
    window.setTimeout(() => fitView({ padding: 0.16, duration: 280 }), 50);
    showToast(`反向同步完成：更新 ${res.updated} 个 / 新增 ${res.added} 个（可 Ctrl+Z 撤销）`);
  }, [fitView, importPlan, showToast]);

  const handleExportTaskPrompt = useCallback(async (mode: TaskPromptMode = 'auto') => {
    try {
      const state = useProjectStore.getState();
      const pkg = buildTaskPromptPackage(state.project, state.selectedNodeId, { mode });
      const files = { 'TASK_PROMPT.md': pkg.markdown };
      const res = await fsAdapter.exportMarkdownPackage(projectDir, files);
      const label = mode === 'delta' ? '增量施工任务包' : '施工任务包';
      const budget = `${pkg.stats.chars.toLocaleString()} 字符 / 约 ${pkg.stats.estimatedTokens.toLocaleString()} tokens`;
      setExportPreview({
        files,
        activeFile: 'TASK_PROMPT.md',
        summary: `已生成${label} TASK_PROMPT.md（${budget}）· ${res.location}`
      });
      showToast(`已生成 exports/TASK_PROMPT.md（约 ${pkg.stats.estimatedTokens} tokens）`);
    } catch (err) {
      showToast(`生成施工包失败：${String(err)}`);
    }
  }, [projectDir, showToast]);

  const handleSaveAiSettings = useCallback(
    async (next: AiSettings) => {
      await saveAiSettings(next);
      setAiSettings(next);
      showToast(`已保存模型配置：${next.model || next.baseUrl}`);
    },
    [showToast]
  );

  const focusNode = useCallback(
    (nodeId: string) => {
      const active = useProjectStore.getState().project.canvases.find(
        c => c.id === useProjectStore.getState().project.activeCanvasId
      );
      const node = active?.nodes.find(n => n.id === nodeId);
      if (!node) return;
      setSelectedNodeId(node.id);
      const w = node.measured?.width ?? 320;
      const h = node.measured?.height ?? 200;
      setCenter(node.position.x + w / 2, node.position.y + h / 2, {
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
        const w = targetNode.measured?.width ?? 320;
        const h = targetNode.measured?.height ?? 200;
        setCenter(targetNode.position.x + w / 2, targetNode.position.y + h / 2, {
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
    const startId = selectedNodeId && activeCanvas?.nodes.some(n => n.id === selectedNodeId)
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

  const refreshSnapshots = useCallback(async () => {
    if (!fsAdapter.isDesktop() || !projectDir) {
      setSnapshots([]);
      return;
    }
    try {
      setSnapshots(await fsAdapter.listSnapshots(projectDir));
    } catch (err) {
      showToast(`读取快照失败：${String(err)}`);
    }
  }, [projectDir, showToast]);

  const handleOpenSnapshots = useCallback(() => {
    setSnapshotsOpen(true);
    refreshSnapshots();
  }, [refreshSnapshots]);

  const handleCreateSnapshot = useCallback(async () => {
    if (!fsAdapter.isDesktop() || !projectDir) {
      showToast('请先在桌面端绑定本地项目目录');
      return;
    }
    try {
      const label = snapshotLabel.trim() || `manual_${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}`;
      await fsAdapter.saveSnapshot(projectDir, label, useProjectStore.getState().project);
      setSnapshotLabel('');
      await refreshSnapshots();
      showToast(`已创建快照：${label}`);
    } catch (err) {
      showToast(`创建快照失败：${String(err)}`);
    }
  }, [projectDir, refreshSnapshots, showToast, snapshotLabel]);

  const handleRestoreSnapshot = useCallback(async (fileName: string) => {
    if (!fsAdapter.isDesktop() || !projectDir) return;
    try {
      const restored = await fsAdapter.restoreSnapshot(projectDir, fileName);
      if (!restored) return;
      pushHistory();
      useProjectStore.setState({
        project: restored,
        selectedNodeId: null,
        selectedEdgeId: null,
        dirty: true
      });
      setSnapshotsOpen(false);
      window.setTimeout(() => fitView({ padding: 0.16, duration: 260 }), 40);
      showToast('已回滚到选定快照（可 Ctrl+Z 撤销）');
    } catch (err) {
      showToast(`恢复快照失败：${String(err)}`);
    }
  }, [fitView, projectDir, pushHistory, showToast]);

  // Drag-edge-to-empty-pane quick node creation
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

  const handleRequestDeleteNode = useCallback(
    (nodeId: string) => {
      const state = useProjectStore.getState();
      const canvas = state.project.canvases.find(c => c.id === state.project.activeCanvasId);
      const node = canvas?.nodes.find(n => n.id === nodeId);
      if (!node) return;
      if (node.data.locked && !node.data.portalTarget) {
        if (prefs.strictRedlineDelete) {
          showToast(`红线节点 ${node.data.shortId} 已锁定：请先点锁解锁，或在设置中关闭「红线强锁定」`);
          return;
        }
        const ok = window.confirm(`确认删除已锁定的红线节点 [${node.data.shortId}] ${node.data.title}？（可 Ctrl+Z 撤回）`);
        if (!ok) return;
      }
      const portals = !node.data.portalTarget
        ? findReferencingPortals(state.project, state.project.activeCanvasId, nodeId)
        : [];
      deleteNode(nodeId);
      if (portals.length > 0) {
        showToast(`已删除 ${node.data.shortId}，注意有 ${portals.length} 个跨画布代理已失效`);
      } else {
        showToast(`已删除节点 ${node.data.shortId}（可 Ctrl+Z 撤销）`);
      }
    },
    [deleteNode, prefs.strictRedlineDelete, showToast]
  );

  const handleDeleteSelected = useCallback(() => {
    const state = useProjectStore.getState();
    if (state.selectedNodeId) {
      handleRequestDeleteNode(state.selectedNodeId);
    } else if (state.selectedEdgeId) {
      deleteEdge(state.selectedEdgeId);
      showToast('已删除选中连线（可 Ctrl+Z 撤销）');
    }
  }, [deleteEdge, handleRequestDeleteNode, showToast]);

  const handleReinitBridge = useCallback(async () => {
    if (!projectDir || !fsAdapter.isDesktop()) {
      showToast('请先在顶栏「目录」绑定本地项目文件夹');
      return;
    }
    try {
      const path = await fsAdapter.initAgentBridge(
        projectDir,
        useProjectStore.getState().project,
        AGENT_BRIDGE_PROTOCOL_MD
      );
      showToast(`已更新 Agent 信箱协议：${path ?? '.agent_bridge'}`);
    } catch (err) {
      showToast(`写入协议失败：${String(err)}`);
    }
  }, [projectDir, showToast]);

  const handleToggleLeftSidebar = useCallback(() => {
    updatePrefs({ sidebarLeftOpen: !prefs.sidebarLeftOpen });
  }, [prefs.sidebarLeftOpen, updatePrefs]);

  const handleToggleRightSidebar = useCallback(() => {
    updatePrefs({ sidebarRightOpen: !prefs.sidebarRightOpen });
  }, [prefs.sidebarRightOpen, updatePrefs]);

  const canSmartPaste =
    viewMode === 'canvas' &&
    !tableModalState &&
    !searchOpen &&
    !snapshotsOpen &&
    !exportPreview &&
    !aiSettingsOpen &&
    !settingsOpen &&
    !importModalOpen;

  useCanvasPaste({
    enabled: canSmartPaste,
    canvasRef,
    projectDir,
    screenToFlowPosition,
    addNodeWithBlock,
    showToast
  });

  const handleShortcutEscape = useCallback(() => {
    setQuickAddMenu(null);
    setContextMenu(null);
    setSearchOpen(false);
    setSnapshotsOpen(false);
    setExportPreview(null);
    setAiSettingsOpen(false);
    setSettingsOpen(false);
    setImportModalOpen(false);
    setTraceRootId(null);
  }, []);

  const handleToggleSearch = useCallback(() => {
    setSearchOpen(prev => !prev);
  }, []);

  useCanvasShortcuts({
    viewMode,
    onEscape: handleShortcutEscape,
    onToggleSearch: handleToggleSearch,
    onSave: handleSaveProject,
    onToggleTrace: handleToggleTrace,
    onDeleteSelected: handleDeleteSelected,
    onToggleLeftSidebar: handleToggleLeftSidebar,
    onToggleRightSidebar: handleToggleRightSidebar,
    onUndo: undo,
    onRedo: redo
  });

  // Search results across all canvases
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: { canvasId: string; canvasName: string; nodeId: string; shortId: string; title: string; x: number; y: number }[] = [];
    project.canvases.forEach(c => {
      c.nodes.forEach(n => {
        const hay = [
          n.data.shortId,
          n.data.title,
          ...n.data.blocks.map(b =>
            b.kind === 'markdown' ? b.content : b.kind === 'table' ? `${b.title} ${b.rows.flat().join(' ')}` : b.description
          )
        ]
          .join(' ')
          .toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({ canvasId: c.id, canvasName: c.name, nodeId: n.id, shortId: n.data.shortId, title: n.data.title, x: n.position.x, y: n.position.y });
        }
      });
    });
    return list;
  }, [project.canvases, searchQuery]);

  // Resolve active table block across any canvas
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

  const handleQuitApp = useCallback(async () => {
    await flushSaveNow();
    await fsAdapter.quitApp();
  }, [flushSaveNow]);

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

  // Double-clicking a Markdown card focuses it inside the non-blocking right writing drawer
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
          onSaveProject={handleSaveProject}
          onImportMarkdown={handleOpenImportModal}
          onExportMarkdown={handleExportMarkdown}
          onOpenSearch={() => setSearchOpen(true)}
          onAutoLayout={handleAutoLayout}
          onOpenSnapshots={handleOpenSnapshots}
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
                <SidebarTree onCollapse={handleToggleLeftSidebar} />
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

              <main ref={canvasRef} className="flex-1 relative min-w-0">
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

                <ReactFlow
                  nodes={activeCanvas?.nodes ?? []}
                  edges={displayEdges}
                  nodeTypes={nodeTypes}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={handleConnect}
                  onConnectStart={handleConnectStart}
                  onConnectEnd={handleConnectEnd}
                  onNodeClick={(_e, node) => {
                    setQuickAddMenu(null);
                    setContextMenu(null);
                    setSelectedNodeId(node.id);
                  }}
                  onEdgeClick={(_e, edge) => {
                    setQuickAddMenu(null);
                    setContextMenu(null);
                    setSelectedEdgeId(edge.id);
                  }}
                  onPaneClick={() => {
                    setQuickAddMenu(null);
                    setContextMenu(null);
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
                  <MiniMap
                    pannable
                    zoomable
                    nodeColor={n => {
                      const cat = (n.data as { category?: keyof typeof NODE_TYPE_META })?.category;
                      return cat ? NODE_TYPE_META[cat]?.color ?? '#6366f1' : '#6366f1';
                    }}
                  />
                </ReactFlow>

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

                {quickAddMenu && (
                  <div
                    className="fixed z-40 w-56 rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl p-2 space-y-1"
                    style={{ left: quickAddMenu.screenX, top: quickAddMenu.screenY }}
                  >
                    <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-slate-400">
                      <span>速建节点并连线</span>
                      <button type="button" onClick={() => setQuickAddMenu(null)} className="hover:text-slate-200">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    {NODE_TEMPLATES.map(tpl => {
                      const meta = NODE_TYPE_META[tpl.category];
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            const pos = {
                              x: Math.round(quickAddMenu.flowPos.x / 16) * 16,
                              y: Math.round((quickAddMenu.flowPos.y - 40) / 16) * 16
                            };
                            addNodeAndConnect(tpl.id, pos, quickAddMenu.origin);
                            setQuickAddMenu(null);
                          }}
                          className="w-full px-2 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left text-xs flex items-center gap-2"
                        >
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                          <span className="truncate">{tpl.name}</span>
                        </button>
                      );
                    })}
                  </div>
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
                  {/* Visible draggable left-edge grip handle (320px ~ 82% viewport width) */}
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
                        rightDragWidth !== null
                          ? 'bg-indigo-500'
                          : 'bg-transparent group-hover:bg-indigo-500/70'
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
            onClose={() => setContextMenu(null)}
            onAddNode={(tplId, pos) => {
              const snapped = { x: Math.round(pos.x / 16) * 16, y: Math.round(pos.y / 16) * 16 };
              addNodeFromTemplate(tplId, snapped);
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
              handleSaveBlockWithUndo(activeMarkdownInfo.canvasId, activeMarkdownInfo.node.id, activeMarkdownInfo.block.id, patch)
            }
            onJumpToShortId={shortId => {
              setMarkdownModalState(null);
              jumpToShortId(shortId);
            }}
            onClose={() => setMarkdownModalState(null)}
          />
        )}

        {searchOpen && (
          <SearchModal
            query={searchQuery}
            results={searchResults}
            onChangeQuery={setSearchQuery}
            onSelect={item => {
              setSearchOpen(false);
              jumpToCanvasNode(item.canvasId, item.nodeId);
            }}
            onClose={() => setSearchOpen(false)}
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
