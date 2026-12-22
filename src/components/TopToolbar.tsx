import React from 'react';
import {
  FileDown,
  FileUp,
  FolderOpen,
  History,
  LayoutGrid,
  Moon,
  Redo2,
  Save,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Table2,
  Undo2,
  Wand2
} from 'lucide-react';
import { APP_VERSION } from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectTemplateId } from '../templates/starterTemplates';

interface TopToolbarProps {
  viewMode: 'canvas' | 'table';
  onChangeViewMode: (mode: 'canvas' | 'table') => void;
  rightPanelTab: 'inspector' | 'assistant';
  onToggleAssistant: () => void;
  onSelectFolder: () => void;
  onSaveProject: () => void;
  onImportMarkdown: () => void;
  onExportMarkdown: () => void;
  onOpenSearch: () => void;
  onAutoLayout: () => void;
  onOpenSnapshots: () => void;
  onOpenSettings: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  viewMode,
  onChangeViewMode,
  rightPanelTab,
  onToggleAssistant,
  onSelectFolder,
  onSaveProject,
  onImportMarkdown,
  onExportMarkdown,
  onOpenSearch,
  onAutoLayout,
  onOpenSnapshots,
  onOpenSettings
}) => {
  const {
    project,
    projectDir,
    theme,
    dirty,
    past,
    future,
    setTheme,
    setProjectName,
    resetFromTemplate,
    undo,
    redo
  } = useProjectStore();

  return (
    <header className="h-12 shrink-0 px-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] flex items-center justify-between gap-2 overflow-hidden">
      <div className="flex items-center gap-2 min-w-0 shrink">
        <img
          src="./app-icon.svg"
          alt="节点地图-KOKA"
          className="w-7 h-7 rounded-lg object-contain bg-white p-0.5 shadow-sm shrink-0 border border-slate-300 dark:border-slate-600"
        />
        <span className="hidden lg:inline text-xs font-bold tracking-tight text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
          节点地图-KOKA
        </span>
        <input
          type="text"
          value={project.name}
          onChange={e => setProjectName(e.target.value)}
          className="text-xs font-semibold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none truncate w-32 xl:w-40 text-slate-500 dark:text-slate-300"
        />
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 whitespace-nowrap">
          {APP_VERSION}
        </span>
        {dirty && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 dark:text-amber-400 shrink-0 whitespace-nowrap">未保存</span>}
        <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden shrink-0 ml-1">
          <button
            type="button"
            onClick={() => onChangeViewMode('canvas')}
            className={`px-2 py-1 text-[11px] flex items-center gap-1 whitespace-nowrap ${
              viewMode === 'canvas'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="节点画布视图"
            aria-label="节点画布视图"
          >
            <LayoutGrid className="w-3 h-3 shrink-0" />
            <span className="hidden xl:inline">画布</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('table')}
            className={`px-2 py-1 text-[11px] flex items-center gap-1 whitespace-nowrap ${
              viewMode === 'table'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="全局总表视图"
            aria-label="全局总表视图"
          >
            <Table2 className="w-3 h-3 shrink-0" />
            <span className="hidden xl:inline">总表</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
          title="全局命令面板与搜索跳转 (Ctrl+K)"
          aria-label="全局命令面板与搜索跳转"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xl:inline">命令/搜索</span>
          <kbd className="text-[10px] font-mono opacity-60 hidden sm:inline">Ctrl+K</kbd>
        </button>

        <button
          type="button"
          onClick={onAutoLayout}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
          title="一键自动整理布局（可 Ctrl+Z 撤销）"
        >
          <LayoutGrid className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400 shrink-0" />
          <span className="hidden 2xl:inline">排版</span>
        </button>

        <select
          defaultValue=""
          onChange={e => {
            const v = e.target.value as ProjectTemplateId | '';
            if (v) resetFromTemplate(v);
            e.target.value = '';
          }}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#161b22] text-xs text-slate-700 dark:text-slate-200 focus:outline-none shrink-0 max-w-[116px]"
          title="切换项目初始模版"
        >
          <option value="" disabled className="bg-white dark:bg-[#161b22] text-slate-500">项目模版...</option>
          <option value="showcase" className="bg-white dark:bg-[#161b22] text-slate-800 dark:text-slate-100">引导示例：王国与恶魔</option>
          <option value="indie_std" className="bg-white dark:bg-[#161b22] text-slate-800 dark:text-slate-100">通用独立游戏骨架</option>
          <option value="rpg" className="bg-white dark:bg-[#161b22] text-slate-800 dark:text-slate-100">RPG / 剧情冒险模版</option>
          <option value="blank" className="bg-white dark:bg-[#161b22] text-slate-800 dark:text-slate-100">极简空白画布</option>
        </select>

        <button
          type="button"
          onClick={undo}
          disabled={!past.length}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 shrink-0"
          title="撤销 (Ctrl+Z)"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!future.length}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 shrink-0"
          title="重做 (Ctrl+Y)"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenSnapshots}
          className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          title="版本快照 (.snapshots)"
        >
          <History className="w-3.5 h-3.5 text-purple-500 dark:text-purple-400" />
        </button>

        <button
          type="button"
          onClick={onSelectFolder}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
          title="选择自定义本地项目路径"
        >
          <FolderOpen className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
          <span className="hidden xl:inline">目录</span>
        </button>

        <button
          type="button"
          onClick={onSaveProject}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
          title="保存项目 (Ctrl+S)"
        >
          <Save className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
          <span className="hidden xl:inline">保存</span>
        </button>

        <button
          type="button"
          onClick={onToggleAssistant}
          className={`px-2 py-1.5 rounded-lg border text-xs flex items-center gap-1 whitespace-nowrap shrink-0 ${
            rightPanelTab === 'assistant'
              ? 'border-indigo-500 bg-indigo-500/20 text-indigo-500 dark:text-indigo-300 font-semibold'
              : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
          title="切换右侧属性检查 / 智能助手"
        >
          {rightPanelTab === 'assistant' ? <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" /> : <Wand2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
          <span className="hidden 2xl:inline">助手</span>
        </button>

        <button
          type="button"
          onClick={onImportMarkdown}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
          title="从 Markdown 反向同步节点（保留坐标与图片）"
        >
          <FileUp className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400 shrink-0" />
          <span className="hidden xl:inline">导入 MD</span>
        </button>

        <button
          type="button"
          onClick={onExportMarkdown}
          className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1 shadow whitespace-nowrap shrink-0"
        >
          <FileDown className="w-3.5 h-3.5 shrink-0" />
          <span>导出 MD</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          title="全局设置（通用 / 红线保护 / Agent 协作 / 崩溃备份 / 快捷键）"
        >
          <Settings className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
        </button>

        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          title="切换暗黑 / 浅色主题"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-500" />}
        </button>
      </div>
    </header>
  );
};
