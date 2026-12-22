import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  FileDown,
  FileUp,
  FolderOpen,
  History,
  LayoutGrid,
  Moon,
  MoreHorizontal,
  Redo2,
  Save,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Table2,
  Undo2,
  Wand2
} from 'lucide-react';
import { APP_VERSION } from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectTemplateId } from '../templates/starterTemplates';

const TEMPLATE_OPTIONS: { id: ProjectTemplateId; label: string; desc: string }[] = [
  { id: 'showcase', label: '引导示例：王国与恶魔', desc: '3 画布完整示范项目' },
  { id: 'indie_std', label: '通用独立游戏骨架', desc: '主循环 / UI / 数值骨架' },
  { id: 'rpg', label: 'RPG / 剧情冒险模版', desc: '剧情分支与角色设定结构' },
  { id: 'blank', label: '极简空白画布', desc: '从零开始自由搭建' }
];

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
  onRequestResetTemplate: (tpl: ProjectTemplateId, label: string) => void;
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
  onRequestResetTemplate,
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
    undo,
    redo
  } = useProjectStore();

  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  const folderShortName = projectDir
    ? projectDir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || projectDir
    : null;

  return (
    <header className="h-12 shrink-0 px-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] flex items-center justify-between gap-2 relative z-30">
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
          className="text-xs font-semibold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none truncate w-28 xl:w-40 text-slate-600 dark:text-slate-200"
          title="点击修改项目名称"
        />
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 whitespace-nowrap">
          {APP_VERSION}
        </span>

        {/* Project folder status badge (replaces separate folder button & clarifies draft vs disk state) */}
        <button
          type="button"
          onClick={onSelectFolder}
          title={
            projectDir
              ? `当前已绑定本地项目目录：${projectDir}（点击切换目录）`
              : '当前尚未绑定本地目录（仅暂存本地恢复草稿），点击绑定项目文件夹落盘保存'
          }
          aria-label="绑定或切换项目目录"
          className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border transition-colors shrink-0 max-w-[140px] ${
            projectDir
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20'
          }`}
        >
          <FolderOpen className="w-3 h-3 shrink-0" />
          <span className="truncate">{folderShortName ?? '未绑目录 · 存本地'}</span>
        </button>

        {dirty && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 dark:text-amber-400 shrink-0 whitespace-nowrap">
            未保存
          </span>
        )}

        <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden shrink-0 ml-0.5">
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
          <span className="hidden lg:inline">命令/搜索</span>
          <kbd className="text-[10px] font-mono opacity-60 hidden sm:inline">Ctrl+K</kbd>
        </button>

        <button
          type="button"
          onClick={onAutoLayout}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
          title="一键自动整理布局（可 Ctrl+Z 撤销）"
          aria-label="一键自动整理布局"
        >
          <LayoutGrid className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400 shrink-0" />
          <span className="hidden xl:inline">排版</span>
        </button>

        <button
          type="button"
          onClick={undo}
          disabled={!past.length}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 shrink-0"
          title="撤销 (Ctrl+Z)"
          aria-label="撤销"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!future.length}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 shrink-0"
          title="重做 (Ctrl+Y)"
          aria-label="重做"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onSaveProject}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
          title="保存项目 (Ctrl+S)"
          aria-label="保存项目"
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
          aria-label="切换智能助手"
        >
          {rightPanelTab === 'assistant' ? (
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Wand2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          )}
          <span className="hidden xl:inline">助手</span>
        </button>

        <button
          type="button"
          onClick={onExportMarkdown}
          className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1 shadow whitespace-nowrap shrink-0"
          aria-label="导出 Markdown"
        >
          <FileDown className="w-3.5 h-3.5 shrink-0" />
          <span>导出 MD</span>
        </button>

        {/* Compact Project Tools & Templates Dropdown (keeps toolbar clean + guards template reset) */}
        <div ref={moreRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMoreOpen(prev => !prev)}
            className={`px-2 py-1.5 rounded-lg border text-xs flex items-center gap-1 transition-colors ${
              moreOpen
                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500 dark:text-indigo-300'
                : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
            title="项目工具：导入 MD / 版本快照 / 切换目录 / 切换项目模版"
            aria-label="更多项目操作"
          >
            <MoreHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden 2xl:inline">项目</span>
            <ChevronDown className="w-3 h-3 opacity-70 shrink-0" />
          </button>

          {moreOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-60 rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl p-1.5 space-y-0.5 z-50 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSelectFolder();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>打开 / 切换本地项目目录</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onImportMarkdown();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200"
              >
                <FileUp className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                <span>从 Markdown 反向同步导入</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenSnapshots();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200"
              >
                <History className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                <span>版本快照管理 (.snapshots)</span>
              </button>

              <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
              <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-indigo-400" />
                <span>切换项目初始模版（需确认）</span>
              </div>
              {TEMPLATE_OPTIONS.map(tpl => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onRequestResetTemplate(tpl.id, tpl.label);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-amber-500/15 text-left flex flex-col gap-0.5 text-slate-700 dark:text-slate-200"
                >
                  <span className="font-medium truncate">{tpl.label}</span>
                  <span className="text-[10px] text-slate-400 truncate">{tpl.desc}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          title="全局设置（托盘 / 红线保护 / Agent 协作 / 崩溃备份 / 快捷键）"
          aria-label="全局设置"
        >
          <Settings className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
        </button>

        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          title="切换暗黑 / 浅色主题"
          aria-label="切换主题"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-500" />}
        </button>
      </div>
    </header>
  );
};
