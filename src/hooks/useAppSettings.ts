import { useCallback, useEffect, useState } from 'react';
import { fsAdapter } from '../adapters/fsAdapter';

export interface AppPreferences {
  strictRedlineDelete: boolean;
  agentBridgeEnabled: boolean;
  closeToTray: boolean;
  showMiniMap: boolean;
  sidebarLeftOpen: boolean;
  sidebarRightOpen: boolean;
  sidebarRightWidth: number;
}

const PREFS_STORAGE_KEY = 'koka_nodemap_prefs_v1';

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  strictRedlineDelete: true,
  agentBridgeEnabled: true,
  closeToTray: true,
  showMiniMap: true,
  sidebarLeftOpen: true,
  sidebarRightOpen: true,
  sidebarRightWidth: 380
};

function readStoredPrefs(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    const rawWidth = typeof parsed.sidebarRightWidth === 'number' && Number.isFinite(parsed.sidebarRightWidth)
      ? Math.round(parsed.sidebarRightWidth)
      : DEFAULT_APP_PREFERENCES.sidebarRightWidth;
    return {
      strictRedlineDelete:
        typeof parsed.strictRedlineDelete === 'boolean'
          ? parsed.strictRedlineDelete
          : DEFAULT_APP_PREFERENCES.strictRedlineDelete,
      agentBridgeEnabled:
        typeof parsed.agentBridgeEnabled === 'boolean'
          ? parsed.agentBridgeEnabled
          : DEFAULT_APP_PREFERENCES.agentBridgeEnabled,
      closeToTray:
        typeof parsed.closeToTray === 'boolean'
          ? parsed.closeToTray
          : DEFAULT_APP_PREFERENCES.closeToTray,
      showMiniMap:
        typeof parsed.showMiniMap === 'boolean'
          ? parsed.showMiniMap
          : DEFAULT_APP_PREFERENCES.showMiniMap,
      sidebarLeftOpen:
        typeof parsed.sidebarLeftOpen === 'boolean'
          ? parsed.sidebarLeftOpen
          : DEFAULT_APP_PREFERENCES.sidebarLeftOpen,
      sidebarRightOpen:
        typeof parsed.sidebarRightOpen === 'boolean'
          ? parsed.sidebarRightOpen
          : DEFAULT_APP_PREFERENCES.sidebarRightOpen,
      sidebarRightWidth: Math.min(1800, Math.max(320, rawWidth))
    };
  } catch {
    return DEFAULT_APP_PREFERENCES;
  }
}

export function useAppSettings() {
  const [prefs, setPrefs] = useState<AppPreferences>(readStoredPrefs);

  useEffect(() => {
    if (!fsAdapter.isDesktop()) return;
    let disposed = false;
    let unlisten: (() => void) | null = null;

    void fsAdapter.getCloseToTray().then(enabled => {
      if (disposed) return;
      setPrefs(prev => {
        if (prev.closeToTray === enabled) return prev;
        const next = { ...prev, closeToTray: enabled };
        try {
          localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
    });

    void fsAdapter
      .listenDesktopEvent<boolean>('tray-settings-changed', enabled => {
        if (disposed || typeof enabled !== 'boolean') return;
        setPrefs(prev => {
          if (prev.closeToTray === enabled) return prev;
          const next = { ...prev, closeToTray: enabled };
          try {
            localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      })
      .then(fn => {
        if (disposed) fn();
        else unlisten = fn;
      });

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<AppPreferences>) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    if (typeof patch.closeToTray === 'boolean' && fsAdapter.isDesktop()) {
      void fsAdapter.setCloseToTray(patch.closeToTray);
    }
  }, []);

  return { prefs, updatePrefs };
}
