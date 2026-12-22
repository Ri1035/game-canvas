import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Command, CornerDownLeft, FolderKanban, Hash, Search, Sparkles, X } from 'lucide-react';

export interface PaletteCommandItem {
  id: string;
  label: string;
  description?: string;
  category: string;
  shortcut?: string;
  keywords?: string[];
  run: () => void;
}

export interface PaletteNodeItem {
  canvasId: string;
  canvasName: string;
  nodeId: string;
  shortId: string;
  title: string;
  isGroup?: boolean;
  searchHaystack: string;
}

export type PaletteFilterScope = 'all' | 'commands' | 'nodes';

export type PaletteEntry =
  | { kind: 'command'; item: PaletteCommandItem }
  | { kind: 'node'; item: PaletteNodeItem };

/**
 * Pure filtering & ranking function for the Ctrl+K command palette.
 * Prefixing query with `>` forces command-only filtering.
 */
export function filterCommandPaletteItems(
  rawQuery: string,
  commands: PaletteCommandItem[],
  nodes: PaletteNodeItem[],
  scope: PaletteFilterScope = 'all'
): { effectiveScope: PaletteFilterScope; matchedCommands: PaletteCommandItem[]; matchedNodes: PaletteNodeItem[] } {
  const trimmed = rawQuery.trim();
  const forceCommands = trimmed.startsWith('>');
  const effectiveScope: PaletteFilterScope = forceCommands ? 'commands' : scope;
  const q = (forceCommands ? trimmed.slice(1).trim() : trimmed).toLowerCase();

  let matchedCommands: PaletteCommandItem[] = [];
  if (effectiveScope !== 'nodes') {
    if (!q) {
      matchedCommands = effectiveScope === 'commands' ? commands : commands.slice(0, 8);
    } else {
      matchedCommands = commands.filter(cmd => {
        const hay = [cmd.label, cmd.description ?? '', cmd.category, ...(cmd.keywords ?? [])]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    }
  }

  let matchedNodes: PaletteNodeItem[] = [];
  if (effectiveScope !== 'commands') {
    matchedNodes = !q
      ? nodes.slice(0, 20)
      : nodes.filter(n => n.searchHaystack.includes(q)).slice(0, 40);
  }

  return { effectiveScope, matchedCommands, matchedNodes };
}

interface CommandPaletteModalProps {
  query: string;
  commands: PaletteCommandItem[];
  nodes: PaletteNodeItem[];
  onChangeQuery: (val: string) => void;
  onSelectNode: (item: PaletteNodeItem) => void;
  onClose: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  query,
  commands,
  nodes,
  onChangeQuery,
  onSelectNode,
  onClose
}) => {
  const [scope, setScope] = useState<PaletteFilterScope>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const { effectiveScope, matchedCommands, matchedNodes } = useMemo(
    () => filterCommandPaletteItems(query, commands, nodes, scope),
    [commands, nodes, query, scope]
  );

  const entries = useMemo<PaletteEntry[]>(
    () => [
      ...matchedCommands.map(item => ({ kind: 'command' as const, item })),
      ...matchedNodes.map(item => ({ kind: 'node' as const, item }))
    ],
    [matchedCommands, matchedNodes]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query, scope]);

  useEffect(() => {
    const el = itemRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  const executeEntry = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    onClose();
    if (entry.kind === 'command') {
      entry.item.run();
    } else {
      onSelectNode(entry.item);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (entries.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(prev => (prev + 1) % entries.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(prev => (prev - 1 + entries.length) % entries.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeEntry(entries[Math.min(activeIndex, entries.length - 1)]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-16 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="全局命令面板"
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          {effectiveScope === 'commands' ? (
            <Command className="w-4 h-4 text-indigo-400 shrink-0" />
          ) : (
            <Search className="w-4 h-4 text-indigo-400 shrink-0" />
          )}
          <input
            autoFocus
            type="text"
            value={query}
            onChange={e => onChangeQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜索节点、表格、正文，或输入 > 执行快捷命令..."
            className="flex-1 bg-transparent text-sm focus:outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭命令面板"
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope filter bar */}
        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0d1117]/60 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'commands', label: '快捷命令 (>)' },
                { id: 'nodes', label: '节点与分组' }
              ] as { id: PaletteFilterScope; label: string }[]
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`px-2 py-0.5 rounded-md transition-colors ${
                  effectiveScope === tab.id
                    ? 'bg-indigo-600 text-white font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            命令 {matchedCommands.length} · 节点 {matchedNodes.length}
          </span>
        </div>

        {/* Results list */}
        <div className="max-h-[420px] overflow-y-auto p-2 space-y-2">
          {entries.length === 0 && (
            <div className="text-center text-xs text-slate-400 py-8">
              未找到匹配的命令或节点，试试切换关键字或输入 <code className="font-mono">&gt;</code> 浏览全部命令
            </div>
          )}

          {matchedCommands.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-indigo-400" />
                <span>快捷命令</span>
              </div>
              {matchedCommands.map((cmd, idx) => {
                const isActive = activeIndex === idx;
                return (
                  <button
                    key={cmd.id}
                    ref={el => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeEntry({ kind: 'command', item: cmd })}
                    className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                      isActive
                        ? 'bg-indigo-600/20 text-indigo-600 dark:text-indigo-200 border border-indigo-500/40'
                        : 'border border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                        {cmd.category}
                      </span>
                      <span className="text-xs font-medium truncate">{cmd.label}</span>
                      {cmd.description && (
                        <span className="text-[11px] text-slate-400 truncate hidden sm:inline">
                          {cmd.description}
                        </span>
                      )}
                    </div>
                    {cmd.shortcut && (
                      <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 shrink-0">
                        {cmd.shortcut}
                      </kbd>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {matchedNodes.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Hash className="w-3 h-3 text-cyan-400" />
                <span>跨画布节点与分组跳转</span>
              </div>
              {matchedNodes.map((node, nIdx) => {
                const flatIdx = matchedCommands.length + nIdx;
                const isActive = activeIndex === flatIdx;
                return (
                  <button
                    key={`${node.canvasId}_${node.nodeId}`}
                    ref={el => {
                      itemRefs.current[flatIdx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setActiveIndex(flatIdx)}
                    onClick={() => executeEntry({ kind: 'node', item: node })}
                    className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                      isActive
                        ? 'bg-indigo-600/20 text-indigo-600 dark:text-indigo-200 border border-indigo-500/40'
                        : 'border border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      {node.isGroup && <FolderKanban className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                      <span className="text-xs font-mono font-bold text-indigo-500 dark:text-indigo-400 shrink-0">
                        {node.shortId}
                      </span>
                      <span className="text-xs font-medium truncate">{node.title}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">{node.canvasName}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0d1117]/60 flex items-center justify-between text-[10px] text-slate-400">
          <div className="flex items-center gap-3">
            <span>↑↓ 选择</span>
            <span className="inline-flex items-center gap-0.5">
              <CornerDownLeft className="w-2.5 h-2.5" /> 执行 / 跳转
            </span>
            <span>Esc 关闭</span>
          </div>
          <span className="font-mono">输入 &gt; 快速筛命令</span>
        </div>
      </div>
    </div>
  );
};
