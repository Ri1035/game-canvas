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
import { SlidersHorizontal, Wand2, X } from 'lucide-react';
import { CanvasNode, CanvasNodeContext } from './components/CanvasNode';
import { SidebarTree } from './components/SidebarTree';
import { InspectorPanel } from './components/InspectorPanel';
import { AssistantPanel } from './components/AssistantPanel';
import { AiSettingsModal } from './components/AiSettingsModal';
import { TopToolbar } from './components/TopToolbar';
import { GlobalTableView } from './components/GlobalTableView';
import { TableModal, parseTsvText } from './components/TableModal';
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
import { computeTraceSets, matchesPerspective, type PerspectiveFilter } from './utils/graphAnalysis';
import { buildTaskPromptMarkdown, lintProject, type LintIssue } from './services/canvasAgent';
import {
  DEFAULT_AI_SETTINGS,
  loadAiSettings,
  saveAiSettings,
  type AiSettings
} from './services/aiClient';
import { NODE_TEMPLATES } from './templates/starterTemplates';
import { NODE_TYPE_META, type GameEdge, type SnapshotMeta, type TableBlock } from './types/schema';

const nodeTypes: NodeTypes = {
  gameNode: CanvasNode
};

const uid = () => Math.random().toString(36).slice(2, 9);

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
    addNodeAndConnect,
    addNodeWithBlock,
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
  const hydratedRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('koka_nodemap_autosave');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const formatClockNow = useCallback(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }, []);

  const [tableModalState, setTableModalState] = useState<{ canvasId: string; nodeId: string; blockId: string } | null>(null);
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

  const handleToggleAutoSave = useCallback(() => {
    setAutoSaveEnabled(prev => {
      const next = !prev;
      try {
        localStorage.setItem('koka_nodemap_autosave', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      showToast(next ? '已开启自动保存（改动后 1.5s 落盘）' : '已关闭自动保存');
      return next;
    });
  }, [showToast]);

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
        if (!lastDir || cancelled) return;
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
      } else {
        const saved = await fsAdapter.loadProject(null);
        if (saved && saved.canvases?.length && !cancelled) {
          loadProjectData(saved, null);
        }
      }
      if (!cancelled) {
        hydratedRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadProjectData, setCustomTemplates, setProjectDir, showToast]);

  // Debounced auto-save (skips desktop mode until a project folder is bound)
  useEffect(() => {
    if (!hydratedRef.current || !dirty || !autoSaveEnabled) return;
    if (fsAdapter.isDesktop() && !projectDir) return;
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    const targetUpdatedAt = project.updatedAt;
    autoSaveTimerRef.current = window.setTimeout(async () => {
      autoSaveTimerRef.current = null;
      try {
        await fsAdapter.saveProject(projectDir, useProjectStore.getState().project);
        setLastSavedAt(formatClockNow());
        if (useProjectStore.getState().project.updatedAt === targetUpdatedAt) {
          markSaved();
        }
      } catch (err) {
        showToast(`自动保存失败：${String(err)}`);
      }
    }, 1500);
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [autoSaveEnabled, dirty, formatClockNow, markSaved, project.updatedAt, projectDir, showToast]);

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
      setLastSavedAt(formatClockNow());
      markSaved();
      showToast(`已保存至 ${loc}`);
    } catch (err) {
      showToast(`保存失败：${String(err)}`);
    }
  }, [formatClockNow, markSaved, projectDir, setProjectDir, showToast]);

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
      const plan = buildMarkdownImportPlan(files);
      setImportPlan(plan);
      if (plan.parsedNodes.length === 0) {
        showToast('所选文件中未检测到 <!-- node:ID --> 锚点');
      }
    } catch (err) {
      showToast(`读取 Markdown 失败：${String(err)}`);
    }
  }, [showToast]);

  const handleParsePastedMarkdown = useCallback(() => {
    if (!importPasteText.trim()) {
      showToast('请先粘贴包含 <!-- node:ID --> 锚点的 Markdown 内容');
      return;
    }
    const plan = buildMarkdownImportPlan([{ fileName: 'pasted.md', content: importPasteText }]);
    setImportPlan(plan);
    if (plan.parsedNodes.length === 0) {
      showToast('未检测到 <!-- node:ID --> 锚点');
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

  const handleExportTaskPrompt = useCallback(async () => {
    try {
      const state = useProjectStore.getState();
      const content = buildTaskPromptMarkdown(state.project, state.selectedNodeId);
      const files = { 'TASK_PROMPT.md': content };
      const res = await fsAdapter.exportMarkdownPackage(projectDir, files);
      setExportPreview({
        files,
        activeFile: 'TASK_PROMPT.md',
        summary: `已生成施工任务包 TASK_PROMPT.md · ${res.location}`
      });
      showToast('已生成 exports/TASK_PROMPT.md');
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

  // Smart Paste on empty canvas
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (viewMode !== 'canvas' || tableModalState || searchOpen || snapshotsOpen || exportPreview || aiSettingsOpen || importModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;

      const items = Array.from(e.clipboardData?.items ?? []);
      const rect = canvasRef.current?.getBoundingClientRect();
      const centerScreen = rect
        ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      const flowPos = screenToFlowPosition(centerScreen);
      const nodePos = { x: Math.round((flowPos.x - 160) / 16) * 16, y: Math.round((flowPos.y - 100) / 16) * 16 };

      const imgItem = items.find(i => i.type.startsWith('image/'));
      if (imgItem) {
        const file = imgItem.getAsFile();
        if (!file) return;
        e.preventDefault();
        const ext = file.type.split('/')[1]?.replace('+xml', '') || 'png';
        const filename = `pasted_${Date.now()}.${ext}`;
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result || '');
          try {
            const saved = await fsAdapter.saveImageAsset(projectDir, filename, dataUrl);
            addNodeWithBlock(
              'note',
              '粘贴参考图',
              { id: uid(), kind: 'image', filename, src: saved.src, assetPath: saved.assetPath, description: '', collapsed: false, previewSize: 'md' },
              nodePos
            );
            showToast(saved.storedOnDisk ? `已创建图片节点并归档至 ${saved.assetPath}` : '已从剪贴板创建图片节点');
          } catch (err) {
            showToast(`图片粘贴失败：${String(err)}`);
          }
        };
        reader.readAsDataURL(file);
        return;
      }

      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text.trim()) return;
      e.preventDefault();

      if (text.includes('\t')) {
        const parsed = parseTsvText(text);
        if (parsed.length > 0) {
          const maxCols = Math.max(...parsed.map(r => r.length));
          const hasHeader = parsed.length >= 2;
          const columns = hasHeader
            ? Array.from({ length: maxCols }, (_, i) => parsed[0][i]?.trim() || `列${i + 1}`)
            : Array.from({ length: maxCols }, (_, i) => `列${i + 1}`);
          const dataRows = (hasHeader ? parsed.slice(1) : parsed).map(r =>
            Array.from({ length: maxCols }, (_, i) => r[i] ?? '')
          );
          addNodeWithBlock('data_table', '粘贴数据表', { id: uid(), kind: 'table', title: '粘贴表格', columns, rows: dataRows }, nodePos);
          showToast(`已从剪贴板创建表格节点（${dataRows.length} 行）`);
          return;
        }
      }

      const firstLine = text.split(/\r?\n/)[0].replace(/^#+\s*/, '').trim();
      addNodeWithBlock('note', firstLine ? firstLine.slice(0, 24) : '粘贴文本节点', { id: uid(), kind: 'markdown', title: '剪贴板文本', content: text }, nodePos);
      showToast('已从剪贴板创建文本节点');
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addNodeWithBlock, aiSettingsOpen, exportPreview, importModalOpen, projectDir, screenToFlowPosition, searchOpen, showToast, snapshotsOpen, tableModalState, viewMode]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'Escape') {
        setQuickAddMenu(null);
        setSearchOpen(false);
        setSnapshotsOpen(false);
        setExportPreview(null);
        setAiSettingsOpen(false);
        setImportModalOpen(false);
        setTraceRootId(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(prev => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject();
        return;
      }
      if (!isEditingText && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 't' && viewMode === 'canvas') {
        e.preventDefault();
        handleToggleTrace();
        return;
      }
      if (!isEditingText && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (!isEditingText && (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveProject, handleToggleTrace, redo, undo, viewMode]);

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

  const handleSaveTableBlock = useCallback(
    (canvasId: string, nodeId: string, blockId: string, patch: Partial<TableBlock>) => {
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
                              b.id === blockId ? ({ ...b, ...patch } as TableBlock) : b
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

  return (
    <CanvasNodeContext.Provider
      value={{
        openTableModal: (nodeId, blockId) =>
          setTableModalState({ canvasId: project.activeCanvasId, nodeId, blockId }),
        focusNode,
        jumpToCanvasNode,
        jumpToShortId,
        perspective,
        traceNodeId: traceResult?.rootId ?? null,
        traceUpstream: traceResult?.upstreamNodes ?? new Set(),
        traceDownstream: traceResult?.downstreamNodes ?? new Set(),
        walkthroughNodeId: walkthroughCurrentId
      }}
    >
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
              <SidebarTree />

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
                    setSelectedNodeId(node.id);
                  }}
                  onEdgeClick={(_e, edge) => {
                    setQuickAddMenu(null);
                    setSelectedEdgeId(edge.id);
                  }}
                  onPaneClick={() => {
                    setQuickAddMenu(null);
                    setSelectedNodeId(null);
                    setSelectedEdgeId(null);
                  }}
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
                    historyIds={walkthroughHistory}
                    onStepTo={handleWalkthroughStep}
                    onStepBack={handleWalkthroughBack}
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

              <section className="w-64 xl:w-80 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] flex flex-col min-h-0 overflow-hidden">
                <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => setRightPanelTab('inspector')}
                    className={`py-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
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
                    className={`py-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                      rightPanelTab === 'assistant'
                        ? 'border-indigo-500 text-indigo-500 dark:text-indigo-300 font-semibold'
                        : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                    }`}
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    智能助手
                  </button>
                </div>
                {rightPanelTab === 'inspector' ? (
                  <InspectorPanel
                    onOpenTableModal={(nodeId, blockId) =>
                      setTableModalState({ canvasId: project.activeCanvasId, nodeId, blockId })
                    }
                    onFocusNode={focusNode}
                    onJumpToCanvasNode={jumpToCanvasNode}
                    onTogglePin={handleTogglePin}
                    isPinned={isSelectedPinned}
                    onNotify={showToast}
                  />
                ) : (
                  <AssistantPanel
                    settings={aiSettings}
                    onOpenSettings={() => setAiSettingsOpen(true)}
                    onExportTaskPrompt={handleExportTaskPrompt}
                    onJumpToIssue={handleJumpToIssue}
                    onNotify={showToast}
                  />
                )}
              </section>
            </>
          )}
        </div>

        <StatusBar
          project={project}
          issues={lintIssues}
          autoSaveEnabled={autoSaveEnabled}
          lastSavedAt={lastSavedAt}
          onToggleAutoSave={handleToggleAutoSave}
          onJumpToIssue={handleJumpToIssue}
        />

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
            project={project}
            onSave={patch =>
              handleSaveTableBlock(activeTableInfo.canvasId, activeTableInfo.node.id, activeTableInfo.block.id, patch)
            }
            onClose={() => setTableModalState(null)}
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
