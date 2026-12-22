import { useCallback, useEffect, useRef, useState } from 'react';
import { fsAdapter } from '../adapters/fsAdapter';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectData } from '../types/schema';

const AUTOSAVE_STORAGE_KEY = 'koka_nodemap_autosave';
const RECOVERY_DRAFT_KEY = 'koka_nodemap_recovery_draft_v1';

export function formatClockNow(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export function loadRecoveryDraft(): ProjectData | null {
  try {
    const raw = localStorage.getItem(RECOVERY_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProjectData;
    return parsed?.canvases?.length ? parsed : null;
  } catch {
    return null;
  }
}

export function clearRecoveryDraft(): void {
  try {
    localStorage.removeItem(RECOVERY_DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function hasRecoveryDraft(): boolean {
  try {
    return Boolean(localStorage.getItem(RECOVERY_DRAFT_KEY));
  } catch {
    return false;
  }
}

interface UseAutoSaveOptions {
  dirty: boolean;
  projectDir: string | null;
  projectUpdatedAt: string;
  markSaved: () => void;
  showToast: (msg: string) => void;
}

export function useAutoSave({
  dirty,
  projectDir,
  projectUpdatedAt,
  markSaved,
  showToast
}: UseAutoSaveOptions) {
  const hydratedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTOSAVE_STORAGE_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const markHydrated = useCallback(() => {
    hydratedRef.current = true;
  }, []);

  const recordSavedNow = useCallback(() => {
    setLastSavedAt(formatClockNow());
  }, []);

  const toggleAutoSave = useCallback(() => {
    setAutoSaveEnabled(prev => {
      const next = !prev;
      try {
        localStorage.setItem(AUTOSAVE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      showToast(next ? '已开启自动保存（改动后 1.5s 落盘/存草稿）' : '已关闭自动保存');
      return next;
    });
  }, [showToast]);

  // Warn user before closing window if there are unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const persistNow = useCallback(async () => {
    if (!hydratedRef.current || !useProjectStore.getState().dirty) return;
    const current = useProjectStore.getState().project;
    const targetUpdatedAt = current.updatedAt;
    if (fsAdapter.isDesktop() && !projectDir) {
      try {
        localStorage.setItem(RECOVERY_DRAFT_KEY, JSON.stringify(current));
        setLastSavedAt(`${formatClockNow()} 草稿`);
        if (useProjectStore.getState().project.updatedAt === targetUpdatedAt) {
          markSaved();
        }
      } catch {
        showToast('草稿缓存空间不足，建议绑定本地项目目录保存');
      }
      return;
    }
    try {
      await fsAdapter.saveProject(projectDir, current);
      if (projectDir) clearRecoveryDraft();
      setLastSavedAt(formatClockNow());
      if (useProjectStore.getState().project.updatedAt === targetUpdatedAt) {
        markSaved();
      }
    } catch (err) {
      showToast(`自动保存失败：${String(err)}`);
    }
  }, [markSaved, projectDir, showToast]);

  // Flush pending edits immediately when hiding to tray or losing window focus
  useEffect(() => {
    const onBlur = () => {
      if (autoSaveEnabled && useProjectStore.getState().dirty) {
        void persistNow();
      }
    };
    window.addEventListener('blur', onBlur);

    let disposed = false;
    const unlisteners: Array<() => void> = [];
    const track = (p: Promise<() => void>) => {
      void p.then(fn => {
        if (disposed) fn();
        else unlisteners.push(fn);
      });
    };
    track(
      fsAdapter.listenDesktopEvent('window-hidden-to-tray', () => {
        if (useProjectStore.getState().dirty) {
          void persistNow();
        }
      })
    );
    // 托盘「完全退出」或关闭窗口退出时：先落盘再退出（后端 4 秒兜底强制退出）
    track(
      fsAdapter.listenDesktopEvent('app-quit-requested', () => {
        void (async () => {
          try {
            await persistNow();
          } finally {
            await fsAdapter.quitApp();
          }
        })();
      })
    );

    return () => {
      disposed = true;
      window.removeEventListener('blur', onBlur);
      unlisteners.forEach(fn => fn());
    };
  }, [autoSaveEnabled, persistNow]);

  // Persist project.json when bound, or local recovery draft when desktop has no bound directory yet
  useEffect(() => {
    if (!hydratedRef.current || !dirty || !autoSaveEnabled) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void persistNow();
    }, 1500);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [autoSaveEnabled, dirty, persistNow, projectUpdatedAt]);

  return {
    autoSaveEnabled,
    lastSavedAt,
    markHydrated,
    recordSavedNow,
    toggleAutoSave,
    flushSaveNow: persistNow
  };
}
