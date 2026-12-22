import { useCallback, useState } from 'react';

export interface AppPreferences {
  strictRedlineDelete: boolean;
  agentBridgeEnabled: boolean;
  sidebarLeftOpen: boolean;
  sidebarRightOpen: boolean;
}

const PREFS_STORAGE_KEY = 'koka_nodemap_prefs_v1';

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  strictRedlineDelete: true,
  agentBridgeEnabled: true,
  sidebarLeftOpen: true,
  sidebarRightOpen: true
};

function readStoredPrefs(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      strictRedlineDelete:
        typeof parsed.strictRedlineDelete === 'boolean'
          ? parsed.strictRedlineDelete
          : DEFAULT_APP_PREFERENCES.strictRedlineDelete,
      agentBridgeEnabled:
        typeof parsed.agentBridgeEnabled === 'boolean'
          ? parsed.agentBridgeEnabled
          : DEFAULT_APP_PREFERENCES.agentBridgeEnabled,
      sidebarLeftOpen:
        typeof parsed.sidebarLeftOpen === 'boolean'
          ? parsed.sidebarLeftOpen
          : DEFAULT_APP_PREFERENCES.sidebarLeftOpen,
      sidebarRightOpen:
        typeof parsed.sidebarRightOpen === 'boolean'
          ? parsed.sidebarRightOpen
          : DEFAULT_APP_PREFERENCES.sidebarRightOpen
    };
  } catch {
    return DEFAULT_APP_PREFERENCES;
  }
}

export function useAppSettings() {
  const [prefs, setPrefs] = useState<AppPreferences>(readStoredPrefs);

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
  }, []);

  return { prefs, updatePrefs };
}
