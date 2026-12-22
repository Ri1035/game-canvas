import { useCallback, useEffect, useRef, useState } from 'react';
import { fsAdapter } from '../adapters/fsAdapter';
import { useProjectStore } from '../store/useProjectStore';

const AUTOSAVE_STORAGE_KEY = 'koka_nodemap_autosave';

export function formatClockNow(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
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
      showToast(next ? '已开启自动保存（改动后 1.5s 落盘）' : '已关闭自动保存');
      return next;
    });
  }, [showToast]);

  useEffect(() => {
    if (!hydratedRef.current || !dirty || !autoSaveEnabled) return;
    if (fsAdapter.isDesktop() && !projectDir) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    const targetUpdatedAt = projectUpdatedAt;
    timerRef.current = window.setTimeout(async () => {
      timerRef.current = null;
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
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [autoSaveEnabled, dirty, markSaved, projectDir, projectUpdatedAt, showToast]);

  return {
    autoSaveEnabled,
    lastSavedAt,
    markHydrated,
    recordSavedNow,
    toggleAutoSave
  };
}
