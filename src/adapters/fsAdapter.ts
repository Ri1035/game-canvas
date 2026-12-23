import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { deepClone } from '../utils/clone';
import type {
  CustomNodeTemplate,
  ImageBlock,
  ImportedMarkdownFile,
  PickedEngineTableFile,
  ProjectData,
  RecentProjectItem,
  SnapshotMeta
} from '../types/schema';

interface SaveAssetResponse {
  assetPath: string;
  fullPath: string;
}

interface ExportResponse {
  exportDir: string;
  written: string[];
}

const LOCAL_STORAGE_KEY = 'game_design_canvas_project_v1';
const LOCAL_TEMPLATES_KEY = 'game_canvas_custom_templates_v1';
const LOCAL_ENGINE_TABLES_KEY = 'koka_browser_engine_tables_v1';

function readBrowserEngineTableStore(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LOCAL_ENGINE_TABLES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeBrowserEngineTableStore(map: Record<string, string>): void {
  try {
    localStorage.setItem(LOCAL_ENGINE_TABLES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in browser preview mode
  }
}

function stripEmbeddedDataUrlsForDisk(project: ProjectData): ProjectData {
  const cloned = deepClone(project);
  cloned.canvases.forEach(canvas => {
    canvas.nodes.forEach(node => {
      node.data.blocks = node.data.blocks.map(block => {
        // Windows WebView2 serves Tauri assets via http://asset.localhost/... rather than asset://
        if (block.kind === 'image' && block.assetPath && block.src && !block.src.startsWith('data:')) {
          return { ...block, src: '' };
        }
        return block;
      });
    });
  });
  return cloned;
}

async function hydrateProjectAssets(dirPath: string, project: ProjectData): Promise<ProjectData> {
  for (const canvas of project.canvases) {
    for (const node of canvas.nodes) {
      for (let i = 0; i < node.data.blocks.length; i++) {
        const block = node.data.blocks[i];
        if (block.kind !== 'image') continue;
        const imgBlock = block as ImageBlock;
        if (!imgBlock.assetPath) continue;
        if (imgBlock.src && imgBlock.src.startsWith('data:')) continue;
        try {
          const fullPath = await invoke<string | null>('resolve_asset_path', {
            dirPath,
            assetPath: imgBlock.assetPath
          });
          if (fullPath) {
            node.data.blocks[i] = { ...imgBlock, src: convertFileSrc(fullPath) };
          }
        } catch {
          // Keep existing block metadata if asset file is missing
        }
      }
    }
  }
  return project;
}

/** 校验读取到的 project.json 结构是否可安全载入（防止异常文件被默认项目自动保存覆盖）。 */
export function isUsableProject(data: unknown): data is ProjectData {
  if (!data || typeof data !== 'object') return false;
  const canvases = (data as { canvases?: unknown }).canvases;
  if (!Array.isArray(canvases) || canvases.length === 0) return false;
  return canvases.every(
    c => c && typeof c === 'object' && Array.isArray((c as { nodes?: unknown }).nodes) && Array.isArray((c as { edges?: unknown }).edges)
  );
}

export const fsAdapter = {
  isDesktop(): boolean {
    return isTauri();
  },

  async getLastProjectDir(): Promise<string | null> {
    if (!isTauri()) return null;
    try {
      return await invoke<string | null>('get_last_project_dir');
    } catch {
      return null;
    }
  },

  async getRecentProjects(): Promise<RecentProjectItem[]> {
    if (!isTauri()) return [];
    try {
      return await invoke<RecentProjectItem[]>('get_recent_projects');
    } catch {
      return [];
    }
  },

  async removeRecentProject(dirPath: string): Promise<RecentProjectItem[]> {
    if (!isTauri()) return [];
    try {
      return await invoke<RecentProjectItem[]>('remove_recent_project', { dirPath });
    } catch {
      return [];
    }
  },

  async openInExplorer(dirPath: string | null, subDir?: string): Promise<string | null> {
    if (!isTauri() || !dirPath) return null;
    return invoke<string>('open_in_explorer', {
      dirPath,
      subDir: subDir ?? null
    });
  },

  async selectProjectDirectory(): Promise<string | null> {
    if (!isTauri()) return null;
    return invoke<string | null>('select_project_directory');
  },

  async loadProject(dirPath: string | null): Promise<ProjectData | null> {
    if (isTauri() && dirPath) {
      const raw = await invoke<string | null>('read_project', { dirPath });
      if (!raw) return null;
      const parsed = JSON.parse(raw) as ProjectData;
      return hydrateProjectAssets(dirPath, parsed);
    }
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ProjectData) : null;
    } catch {
      return null;
    }
  },

  async saveProject(dirPath: string | null, project: ProjectData): Promise<string> {
    if (isTauri() && dirPath) {
      const cleaned = stripEmbeddedDataUrlsForDisk(project);
      const serialized = JSON.stringify(cleaned, null, 2);
      return invoke<string>('write_project', { dirPath, jsonString: serialized });
    }
    const serialized = JSON.stringify(project, null, 2);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota errors in browser fallback
    }
    return '浏览器本地缓存 (localStorage)';
  },

  async saveImageAsset(
    dirPath: string | null,
    filename: string,
    dataUrl: string
  ): Promise<{ src: string; assetPath?: string; storedOnDisk: boolean }> {
    if (isTauri() && dirPath) {
      const res = await invoke<SaveAssetResponse>('save_asset', {
        dirPath,
        filename,
        base64Data: dataUrl
      });
      return {
        src: convertFileSrc(res.fullPath),
        assetPath: res.assetPath,
        storedOnDisk: true
      };
    }
    return {
      src: dataUrl,
      assetPath: undefined,
      storedOnDisk: false
    };
  },

  async exportMarkdownPackage(
    dirPath: string | null,
    filesMap: Record<string, string>
  ): Promise<{ mode: 'desktop' | 'browser'; location: string; count: number }> {
    if (isTauri() && dirPath) {
      const res = await invoke<ExportResponse>('export_files', {
        dirPath,
        filesMap
      });
      return {
        mode: 'desktop',
        location: res.exportDir,
        count: res.written.length
      };
    }
    const combined = Object.entries(filesMap)
      .map(([name, content]) => `<!-- FILE: ${name} -->\n\n${content}`)
      .join('\n\n---\n\n');
    const blob = new Blob([combined], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'game_canvas_export.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return {
      mode: 'browser',
      location: '已下载 game_canvas_export.md',
      count: Object.keys(filesMap).length
    };
  },

  async saveSnapshot(dirPath: string | null, label: string, project: ProjectData): Promise<SnapshotMeta | null> {
    if (!isTauri() || !dirPath) return null;
    const cleaned = stripEmbeddedDataUrlsForDisk(project);
    return invoke<SnapshotMeta>('save_snapshot', {
      dirPath,
      label,
      jsonString: JSON.stringify(cleaned, null, 2)
    });
  },

  async listSnapshots(dirPath: string | null): Promise<SnapshotMeta[]> {
    if (!isTauri() || !dirPath) return [];
    return invoke<SnapshotMeta[]>('list_snapshots', { dirPath });
  },

  async restoreSnapshot(dirPath: string | null, fileName: string): Promise<ProjectData | null> {
    if (!isTauri() || !dirPath) return null;
    const raw = await invoke<string>('read_snapshot', { dirPath, fileName });
    const parsed = JSON.parse(raw) as ProjectData;
    return hydrateProjectAssets(dirPath, parsed);
  },

  async pickMarkdownFiles(): Promise<ImportedMarkdownFile[]> {
    if (isTauri()) {
      return invoke<ImportedMarkdownFile[]>('pick_markdown_files');
    }
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.md,.markdown,text/markdown,text/plain';
      input.multiple = true;
      input.onchange = async () => {
        const files = Array.from(input.files ?? []);
        const results: ImportedMarkdownFile[] = [];
        for (const f of files) {
          results.push({ fileName: f.name, content: await f.text() });
        }
        resolve(results);
      };
      input.oncancel = () => resolve([]);
      input.click();
    });
  },

  async pickEngineTableFile(projectDir: string | null): Promise<PickedEngineTableFile | null> {
    if (isTauri()) {
      const picked = await invoke<PickedEngineTableFile | null>('pick_engine_table_file', {
        projectDir: projectDir ?? null
      });
      if (!picked) return null;
      return {
        ...picked,
        format: picked.format === 'csv' ? 'csv' : 'json'
      };
    }
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,.csv,application/json,text/csv';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        const content = await file.text();
        const format: 'json' | 'csv' = file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json';
        const bindingPath = `data/${file.name}`;
        const cache = readBrowserEngineTableStore();
        cache[bindingPath] = content;
        writeBrowserEngineTableStore(cache);
        resolve({
          bindingPath,
          displayPath: `${bindingPath}（浏览器本地模拟）`,
          format,
          content
        });
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  },

  async readEngineTableFile(projectDir: string | null, bindingPath: string): Promise<string> {
    if (isTauri()) {
      return invoke<string>('read_engine_table_file', {
        projectDir: projectDir ?? null,
        bindingPath
      });
    }
    const cache = readBrowserEngineTableStore();
    if (!(bindingPath in cache)) {
      throw new Error(`浏览器预览缓存中未找到 ${bindingPath}，请先绑定或写回一次`);
    }
    return cache[bindingPath];
  },

  async writeEngineTableFile(projectDir: string | null, bindingPath: string, content: string): Promise<string> {
    if (isTauri()) {
      return invoke<string>('write_engine_table_file', {
        projectDir: projectDir ?? null,
        bindingPath,
        content
      });
    }
    const cache = readBrowserEngineTableStore();
    cache[bindingPath] = content;
    writeBrowserEngineTableStore(cache);
    return `${bindingPath}（浏览器预览缓存）`;
  },

  async loadCustomTemplates(): Promise<CustomNodeTemplate[]> {
    try {
      const raw = isTauri()
        ? await invoke<string>('load_custom_templates')
        : localStorage.getItem(LOCAL_TEMPLATES_KEY) ?? '[]';
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as CustomNodeTemplate[]) : [];
    } catch {
      return [];
    }
  },

  async saveCustomTemplates(templates: CustomNodeTemplate[]): Promise<void> {
    const jsonString = JSON.stringify(templates, null, 2);
    if (isTauri()) {
      await invoke('save_custom_templates', { jsonString });
      return;
    }
    try {
      localStorage.setItem(LOCAL_TEMPLATES_KEY, jsonString);
    } catch {
      // Ignore storage errors in browser preview mode
    }
  },

  async initAgentBridge(dirPath: string | null, project: ProjectData, protocolMd: string): Promise<string | null> {
    if (!isTauri() || !dirPath) return null;
    const cleaned = stripEmbeddedDataUrlsForDisk(project);
    return invoke<string>('init_agent_bridge', {
      dirPath,
      stateJson: JSON.stringify(cleaned, null, 2),
      protocolMd
    });
  },

  async writeAgentBridgeState(dirPath: string | null, project: ProjectData): Promise<void> {
    if (!isTauri() || !dirPath) return;
    const cleaned = stripEmbeddedDataUrlsForDisk(project);
    await invoke('write_agent_bridge_state', {
      dirPath,
      stateJson: JSON.stringify(cleaned, null, 2)
    });
  },

  async pollAgentBridgeInbox(dirPath: string | null): Promise<{ fileName: string; content: string }[]> {
    if (!isTauri() || !dirPath) return [];
    return invoke<{ fileName: string; content: string }[]>('poll_agent_bridge_inbox', { dirPath });
  },

  async completeAgentBridgeCommand(dirPath: string | null, fileName: string, result: unknown): Promise<void> {
    if (!isTauri() || !dirPath) return;
    await invoke('complete_agent_bridge_command', {
      dirPath,
      fileName,
      resultJson: JSON.stringify(result, null, 2)
    });
  },

  async getCloseToTray(): Promise<boolean> {
    if (!isTauri()) return true;
    try {
      return await invoke<boolean>('get_close_to_tray');
    } catch {
      return true;
    }
  },

  async setCloseToTray(enabled: boolean): Promise<boolean> {
    if (!isTauri()) return enabled;
    return invoke<boolean>('set_close_to_tray', { enabled });
  },

  async quitApp(): Promise<void> {
    if (!isTauri()) return;
    await invoke('quit_app');
  },

  async listenDesktopEvent<T>(eventName: string, handler: (payload: T) => void): Promise<() => void> {
    if (!isTauri()) return () => {};
    try {
      return await listen<T>(eventName, ev => handler(ev.payload));
    } catch {
      return () => {};
    }
  }
};
