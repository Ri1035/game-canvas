import { useCallback, useEffect, useState } from 'react';
import { fsAdapter, isUsableProject } from '../adapters/fsAdapter';
import { AGENT_BRIDGE_PROTOCOL_MD } from '../services/agentBridge';
import {
  DEFAULT_AI_SETTINGS,
  loadAiSettings,
  saveAiSettings,
  type AiSettings
} from '../services/aiClient';
import { buildTaskPromptPackage, type TaskPromptMode } from '../services/canvasAgent';
import { useProjectStore } from '../store/useProjectStore';
import type { RecentProjectItem, SnapshotMeta } from '../types/schema';
import { sortNodesParentsFirst } from '../utils/groupUtils';
import { buildAgentExportPackage } from '../utils/markdownExporter';
import {
  applyMarkdownImport,
  buildMarkdownImportPlan,
  type MarkdownImportPlan
} from '../utils/markdownImporter';
import { loadRecoveryDraft } from './useAutoSave';

export interface ConfirmDialogRequest {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

export interface ExportPreviewState {
  files: Record<string, string>;
  activeFile: string;
  summary: string;
}

interface UseProjectIOOptions {
  markHydrated: () => void;
  recordSavedNow: () => void;
  flushSaveNow: () => Promise<void>;
  fitView: (opts?: { padding?: number; duration?: number }) => void;
  showToast: (msg: string) => void;
  requestConfirm: (req: ConfirmDialogRequest | null) => void;
}

export function useProjectIO({
  markHydrated,
  recordSavedNow,
  flushSaveNow,
  fitView,
  showToast,
  requestConfirm
}: UseProjectIOOptions) {
  const {
    projectDir,
    setProjectDir,
    loadProjectData,
    markSaved,
    saveExportSnapshot,
    setCustomTemplates,
    pushHistory
  } = useProjectStore();

  const [aiSettings, setAiSettings] = useState<AiSettings>(DEFAULT_AI_SETTINGS);
  const [recentProjects, setRecentProjects] = useState<RecentProjectItem[]>([]);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importPasteText, setImportPasteText] = useState('');
  const [importPlan, setImportPlan] = useState<MarkdownImportPlan | null>(null);
  const [exportPreview, setExportPreview] = useState<ExportPreviewState | null>(null);

  const refreshRecentProjects = useCallback(async () => {
    if (!fsAdapter.isDesktop()) return;
    const list = await fsAdapter.getRecentProjects();
    setRecentProjects(list);
  }, []);

  // Initial load & hydration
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
          try {
            const saved = await fsAdapter.loadProject(lastDir);
            if (cancelled) return;
            if (saved && !isUsableProject(saved)) {
              showToast(`上次项目 project.json 结构异常，已暂停绑定以保护原文件：${lastDir}`);
            } else {
              setProjectDir(lastDir);
              if (saved) {
                loadProjectData(saved, lastDir);
                showToast(`已恢复上次项目：${lastDir}`);
              }
            }
          } catch (err) {
            if (!cancelled) {
              showToast(`读取上次项目失败，已暂停绑定以保护原文件（可用 project.json.bak 恢复）：${String(err)}`);
            }
          }
        } else if (!cancelled) {
          const draft = loadRecoveryDraft();
          if (draft) {
            loadProjectData(draft, null);
            showToast('已恢复上次未绑定目录的自动草稿');
          }
        }
        if (!cancelled) {
          const recent = await fsAdapter.getRecentProjects();
          if (!cancelled) setRecentProjects(recent);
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

  const openDirectoryAndBind = useCallback(
    async (dir: string) => {
      const existing = await fsAdapter.loadProject(dir);
      if (existing && !isUsableProject(existing)) {
        showToast(`该目录的 project.json 结构异常，已取消绑定以保护原文件：${dir}`);
        return;
      }
      setProjectDir(dir);
      if (existing) {
        loadProjectData(existing, dir);
        showToast(`已打开项目：${existing.name}（${dir}）`);
      } else {
        await fsAdapter.saveProject(dir, useProjectStore.getState().project);
        markSaved();
        showToast(`已绑定并初始化新项目目录：${dir}`);
      }
      await refreshRecentProjects();
      window.setTimeout(() => fitView({ padding: 0.16, duration: 260 }), 45);
    },
    [fitView, loadProjectData, markSaved, refreshRecentProjects, setProjectDir, showToast]
  );

  const handleSelectFolder = useCallback(async () => {
    if (!fsAdapter.isDesktop()) {
      showToast('当前为浏览器预览模式，使用桌面版即可绑定与切换本地项目目录');
      return;
    }
    try {
      if (useProjectStore.getState().dirty && useProjectStore.getState().projectDir) {
        await flushSaveNow();
      }
      const dir = await fsAdapter.selectProjectDirectory();
      if (!dir) return;
      await openDirectoryAndBind(dir);
    } catch (err) {
      showToast(`打开目录失败：${String(err)}`);
    }
  }, [flushSaveNow, openDirectoryAndBind, showToast]);

  const handleSwitchRecentProject = useCallback(
    async (targetDir: string) => {
      if (!fsAdapter.isDesktop()) return;
      try {
        await flushSaveNow();
        await openDirectoryAndBind(targetDir);
      } catch (err) {
        showToast(`切换项目失败：${String(err)}`);
      }
    },
    [flushSaveNow, openDirectoryAndBind, showToast]
  );

  const handleRemoveRecentProject = useCallback(async (targetDir: string) => {
    if (!fsAdapter.isDesktop()) return;
    const next = await fsAdapter.removeRecentProject(targetDir);
    setRecentProjects(next);
  }, []);

  const handleOpenExplorer = useCallback(
    async (subDir?: string) => {
      const currentDir = useProjectStore.getState().projectDir;
      if (!fsAdapter.isDesktop() || !currentDir) {
        showToast('请先在桌面端绑定本地项目目录');
        return;
      }
      try {
        await fsAdapter.openInExplorer(currentDir, subDir);
      } catch (err) {
        showToast(`打开文件夹失败：${String(err)}`);
      }
    },
    [showToast]
  );

  const handleSaveProject = useCallback(async () => {
    const doSave = async (targetDir: string | null) => {
      try {
        const loc = await fsAdapter.saveProject(targetDir, useProjectStore.getState().project);
        recordSavedNow();
        markSaved();
        await refreshRecentProjects();
        showToast(`已保存至 ${loc}`);
      } catch (err) {
        showToast(`保存失败：${String(err)}`);
      }
    };

    try {
      const dir = projectDir;
      if (fsAdapter.isDesktop() && !dir) {
        const picked = await fsAdapter.selectProjectDirectory();
        if (!picked) return;
        const existing = await fsAdapter.loadProject(picked).catch(() => 'unreadable' as const);
        if (existing === 'unreadable' || (existing && !isUsableProject(existing))) {
          showToast('该目录已有无法识别的 project.json，已取消保存以保护原文件');
          return;
        }
        if (existing) {
          requestConfirm({
            title: '覆盖已有项目目录',
            message: `该目录已存在项目「${existing.name}」。确认用当前画布覆盖吗？（原文件将自动备份为 project.json.bak）`,
            confirmLabel: '确认覆盖保存',
            danger: true,
            onConfirm: () => {
              requestConfirm(null);
              setProjectDir(picked);
              void doSave(picked);
            }
          });
          return;
        }
        setProjectDir(picked);
        await doSave(picked);
        return;
      }
      await doSave(dir);
    } catch (err) {
      showToast(`保存失败：${String(err)}`);
    }
  }, [markSaved, projectDir, recordSavedNow, refreshRecentProjects, requestConfirm, setProjectDir, showToast]);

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

  const handleExportTaskPrompt = useCallback(
    async (mode: TaskPromptMode = 'auto') => {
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
    },
    [projectDir, showToast]
  );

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
    void refreshSnapshots();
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

  const handleRestoreSnapshot = useCallback(
    async (fileName: string) => {
      if (!fsAdapter.isDesktop() || !projectDir) return;
      try {
        const restored = await fsAdapter.restoreSnapshot(projectDir, fileName);
        if (!restored || !isUsableProject(restored)) {
          showToast('快照数据结构异常，已取消回滚');
          return;
        }
        pushHistory();
        const validCanvasId = restored.canvases.some(c => c.id === restored.activeCanvasId)
          ? restored.activeCanvasId
          : restored.canvases[0].id;
        useProjectStore.setState({
          project: {
            ...restored,
            activeCanvasId: validCanvasId,
            canvases: restored.canvases.map(c => ({
              ...c,
              nodes: sortNodesParentsFirst(c.nodes)
            }))
          },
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
    },
    [fitView, projectDir, pushHistory, showToast]
  );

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

  const handleSaveAiSettings = useCallback(
    async (next: AiSettings) => {
      await saveAiSettings(next);
      setAiSettings(next);
      showToast(`已保存模型配置：${next.model || next.baseUrl}`);
    },
    [showToast]
  );

  const handleQuitApp = useCallback(async () => {
    await flushSaveNow();
    await fsAdapter.quitApp();
  }, [flushSaveNow]);

  return {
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
  };
}
