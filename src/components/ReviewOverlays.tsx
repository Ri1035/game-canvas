import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Columns2,
  Crosshair,
  GitBranch,
  Pin,
  Play,
  RotateCcw,
  ShieldCheck,
  X
} from 'lucide-react';
import {
  APP_VERSION,
  DEV_STATUS_META,
  NODE_TYPE_META,
  type CanvasPage,
  type GameNode,
  type ProjectData
} from '../types/schema';
import { PERSPECTIVE_OPTIONS, type PerspectiveFilter } from '../utils/graphAnalysis';
import { isGroupNode } from '../utils/groupUtils';
import type { LintIssue } from '../services/canvasAgent';

interface ReviewToolbarProps {
  perspective: PerspectiveFilter;
  onChangePerspective: (p: PerspectiveFilter) => void;
  traceActive: boolean;
  canTrace: boolean;
  onToggleTrace: () => void;
  walkthroughActive: boolean;
  onToggleWalkthrough: () => void;
  splitOpen: boolean;
  canSplit: boolean;
  onToggleSplit: () => void;
}

export const ReviewToolbar: React.FC<ReviewToolbarProps> = ({
  perspective,
  onChangePerspective,
  traceActive,
  canTrace,
  onToggleTrace,
  walkthroughActive,
  onToggleWalkthrough,
  splitOpen,
  canSplit,
  onToggleSplit
}) => (
  <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 flex-wrap max-w-[calc(100%-24px)]">
    <div className="flex items-center rounded-xl bg-white/95 dark:bg-[#161b22]/95 backdrop-blur border border-slate-300 dark:border-slate-700 p-0.5 shadow-lg">
      {PERSPECTIVE_OPTIONS.map(opt => (
        <button
          key={opt.key}
          type="button"
          onClick={() => onChangePerspective(opt.key)}
          className={`px-2 py-1 rounded-lg text-[11px] transition-colors whitespace-nowrap ${
            perspective === opt.key
              ? 'bg-indigo-600 text-white font-semibold'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>

    <button
      type="button"
      onClick={onToggleTrace}
      disabled={!canTrace && !traceActive}
      className={`px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center gap-1 shadow-lg backdrop-blur whitespace-nowrap ${
        traceActive
          ? 'bg-cyan-600 text-white border-cyan-500 font-semibold'
          : 'bg-white/95 dark:bg-[#161b22]/95 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-cyan-500/60 disabled:opacity-45'
      }`}
      title="高亮选中节点的全部上游输入链与下游影响链 (快捷键 T)"
    >
      <GitBranch className="w-3 h-3 shrink-0" />
      <span>{traceActive ? '清除 Trace' : '影响链 Trace'}</span>
    </button>

    <button
      type="button"
      onClick={onToggleWalkthrough}
      className={`px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center gap-1 shadow-lg backdrop-blur whitespace-nowrap ${
        walkthroughActive
          ? 'bg-emerald-600 text-white border-emerald-500 font-semibold'
          : 'bg-white/95 dark:bg-[#161b22]/95 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500/60'
      }`}
      title="沿连线步进推演玩家动线"
    >
      <Play className="w-3 h-3 shrink-0" />
      <span>{walkthroughActive ? '退出推演' : '流程推演'}</span>
    </button>

    {canSplit && (
      <button
        type="button"
        onClick={onToggleSplit}
        className={`px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center gap-1 shadow-lg backdrop-blur whitespace-nowrap ${
          splitOpen
            ? 'bg-purple-600 text-white border-purple-500 font-semibold'
            : 'bg-white/95 dark:bg-[#161b22]/95 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-purple-500/60'
        }`}
        title="开启/关闭双画布对比分屏"
      >
        <Columns2 className="w-3 h-3 shrink-0" />
        <span>分屏对照</span>
      </button>
    )}
  </div>
);

interface PinnedRef {
  canvasId: string;
  nodeId: string;
}

interface PinnedCardsOverlayProps {
  project: ProjectData;
  pinned: PinnedRef[];
  onUnpin: (canvasId: string, nodeId: string) => void;
  onJump: (canvasId: string, nodeId: string) => void;
}

export const PinnedCardsOverlay: React.FC<PinnedCardsOverlayProps> = ({
  project,
  pinned,
  onUnpin,
  onJump
}) => {
  if (pinned.length === 0) return null;
  return (
    <div className="absolute bottom-3 left-14 z-20 flex gap-2 max-w-[60%] overflow-x-auto pb-1">
      {pinned.map(ref => {
        const canvas = project.canvases.find(c => c.id === ref.canvasId);
        const node = canvas?.nodes.find(n => n.id === ref.nodeId);
        if (!node) return null;
        const meta = NODE_TYPE_META[node.data.category] ?? NODE_TYPE_META.note;
        const firstMd = node.data.blocks.find(b => b.kind === 'markdown');
        return (
          <div
            key={`${ref.canvasId}::${ref.nodeId}`}
            className="w-60 shrink-0 rounded-xl bg-white/95 dark:bg-[#161b22]/95 backdrop-blur border border-amber-500/50 shadow-xl overflow-hidden text-xs"
          >
            <div className="h-1" style={{ backgroundColor: meta.color }} />
            <div className="p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono font-bold text-[10px] text-amber-500 dark:text-amber-400 flex items-center gap-1 truncate">
                  <Pin className="w-2.5 h-2.5 shrink-0" />
                  {node.data.shortId} · {canvas?.name}
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onJump(ref.canvasId, ref.nodeId)}
                    className="p-0.5 text-slate-400 hover:text-indigo-400"
                    title="定位到此节点"
                  >
                    <Crosshair className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUnpin(ref.canvasId, ref.nodeId)}
                    className="p-0.5 text-slate-400 hover:text-red-400"
                    title="取消钉选"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="font-semibold truncate">{node.data.title}</div>
              {firstMd && firstMd.kind === 'markdown' && (
                <div className="text-[11px] text-slate-500 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap leading-snug">
                  {firstMd.content || '（空文本）'}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface WalkthroughOverlayProps {
  activeCanvas: CanvasPage;
  allCanvases: CanvasPage[];
  historyIds: string[];
  onStepTo: (nodeId: string) => void;
  onStepBack: () => void;
  onJumpCrossCanvas: (canvasId: string, nodeId: string) => void;
  onExit: () => void;
}

export const WalkthroughOverlay: React.FC<WalkthroughOverlayProps> = ({
  activeCanvas,
  allCanvases,
  historyIds,
  onStepTo,
  onStepBack,
  onJumpCrossCanvas,
  onExit
}) => {
  if (historyIds.length === 0) return null;
  const currentId = historyIds[historyIds.length - 1];
  const nodeMap = new Map<string, GameNode>(activeCanvas.nodes.map(n => [n.id, n]));
  const current = nodeMap.get(currentId);
  if (!current) return null;

  const outgoing = activeCanvas.edges.filter(e => e.source === currentId);
  const firstMd = current.data.blocks.find(b => b.kind === 'markdown');
  const resolvePortalSource = (node: GameNode) => {
    if (!node.data.portalTarget) return null;
    const srcCanvas = allCanvases.find(c => c.id === node.data.portalTarget?.canvasId);
    const srcNode = srcCanvas?.nodes.find(n => n.id === node.data.portalTarget?.nodeId);
    return srcCanvas && srcNode ? { srcCanvas, srcNode } : null;
  };
  const currentPortalSource = resolvePortalSource(current);

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-[520px] rounded-2xl bg-white/95 dark:bg-[#161b22]/95 backdrop-blur border border-emerald-500/60 shadow-2xl p-3 text-xs space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Play className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="font-mono font-bold text-emerald-500 dark:text-emerald-400 whitespace-nowrap shrink-0">{current.data.shortId}</span>
          <span className="font-bold truncate">{current.data.title}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={historyIds.length <= 1}
            onClick={onStepBack}
            className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3 shrink-0" /> 回退
          </button>
          <button
            type="button"
            onClick={onExit}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-200"
            title="退出推演"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Path breadcrumb */}
      <div className="text-[10px] font-mono text-slate-400 truncate">
        路径：{historyIds.map(id => nodeMap.get(id)?.data.shortId ?? id).join(' → ')}
      </div>

      {firstMd && firstMd.kind === 'markdown' && (
        <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 whitespace-pre-wrap">
          {firstMd.content}
        </div>
      )}

      {/* Outgoing branch choices */}
      <div className="flex flex-wrap gap-1.5 pt-1">
        {currentPortalSource && (
          <button
            type="button"
            onClick={() => onJumpCrossCanvas(currentPortalSource.srcCanvas.id, currentPortalSource.srcNode.id)}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600/15 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-600 dark:text-indigo-300 font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <span>跨画布跳源节点</span>
            <ArrowRight className="w-3 h-3 shrink-0" />
            <span className="font-mono">{currentPortalSource.srcNode.data.shortId}</span>
            <span className="truncate max-w-[120px]">{currentPortalSource.srcCanvas.name}</span>
          </button>
        )}
        {outgoing.length === 0 ? (
          !currentPortalSource && (
            <span className="text-[11px] text-amber-500 dark:text-amber-400 italic">
              到达终点：当前节点无输出连线
            </span>
          )
        ) : (
          outgoing.map(e => {
            const dst = nodeMap.get(e.target);
            if (!dst) return null;
            const dstPortal = resolvePortalSource(dst);
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => onStepTo(dst.id)}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 font-medium flex items-center gap-1 whitespace-nowrap"
              >
                <span>{e.label ? String(e.label) : '前往'}</span>
                <ArrowRight className="w-3 h-3 shrink-0" />
                <span className="font-mono">{dst.data.shortId}</span>
                <span className="truncate max-w-[140px]">{dst.data.title}</span>
                {dstPortal && (
                  <span className="px-1 rounded bg-indigo-500/20 text-indigo-400 text-[9px]">跨画布</span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

interface SplitCanvasPaneProps {
  project: ProjectData;
  splitCanvasId: string;
  onChangeSplitCanvas: (canvasId: string) => void;
  onJumpToNode: (canvasId: string, nodeId: string) => void;
  onClose: () => void;
}

export const SplitCanvasPane: React.FC<SplitCanvasPaneProps> = ({
  project,
  splitCanvasId,
  onChangeSplitCanvas,
  onJumpToNode,
  onClose
}) => {
  const targetCanvas =
    project.canvases.find(c => c.id === splitCanvasId) ??
    project.canvases.find(c => c.id !== project.activeCanvasId) ??
    project.canvases[0];

  if (!targetCanvas) return null;

  return (
    <aside className="w-52 xl:w-60 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0f141b] flex flex-col min-h-0 overflow-hidden">
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <select
          value={targetCanvas.id}
          onChange={e => onChangeSplitCanvas(e.target.value)}
          className="flex-1 min-w-0 px-2 py-1 rounded text-xs bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700"
        >
          {project.canvases.map(c => (
            <option key={c.id} value={c.id} className="bg-white dark:bg-[#161b22]">
              {c.name} ({c.nodes.length})
            </option>
          ))}
        </select>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-200 p-1" title="关闭分屏">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {targetCanvas.nodes.length === 0 && (
          <div className="text-xs text-slate-400 text-center py-6">此画布暂无节点</div>
        )}
        {targetCanvas.nodes.map(node => {
          const meta = NODE_TYPE_META[node.data.category] ?? NODE_TYPE_META.note;
          const status = DEV_STATUS_META[node.data.status] ?? DEV_STATUS_META.draft;
          const md = node.data.blocks.find(b => b.kind === 'markdown');
          const tbl = node.data.blocks.find(b => b.kind === 'table');
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onJumpToNode(targetCanvas.id, node.id)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-500/60 bg-white dark:bg-[#161b22] p-2.5 text-left space-y-1 transition-colors"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded" style={{ backgroundColor: meta.badgeBg, color: meta.color }}>
                  {node.data.shortId}
                </span>
                <span className="text-[10px]" style={{ color: status.color }}>{status.label}</span>
              </div>
              <div className="text-xs font-semibold truncate">{node.data.title}</div>
              {md && md.kind === 'markdown' && (
                <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 whitespace-pre-wrap">
                  {md.content}
                </div>
              )}
              {tbl && tbl.kind === 'table' && (
                <div className="text-[10px] text-cyan-500 dark:text-cyan-400 font-mono">
                  表：{tbl.title}（{tbl.rows.length} 行）
                </div>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
};

interface StatusBarProps {
  project: ProjectData;
  issues: LintIssue[];
  autoSaveEnabled: boolean;
  lastSavedAt: string | null;
  agentBridgeActive?: boolean;
  lastAgentSyncAt?: string | null;
  onOpenAgentSettings?: () => void;
  onToggleAutoSave: () => void;
  onJumpToIssue: (issue: LintIssue) => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  project,
  issues,
  autoSaveEnabled,
  lastSavedAt,
  agentBridgeActive,
  lastAgentSyncAt,
  onOpenAgentSettings,
  onToggleAutoSave,
  onJumpToIssue
}) => {
  const [open, setOpen] = useState(false);
  const totalNodes = project.canvases.reduce((acc, c) => acc + c.nodes.filter(n => !isGroupNode(n)).length, 0);
  const totalGroups = project.canvases.reduce((acc, c) => acc + c.nodes.filter(isGroupNode).length, 0);
  const totalEdges = project.canvases.reduce((acc, c) => acc + c.edges.length, 0);
  const errorCount = issues.filter(i => i.severity === 'error').length;
  const warnCount = issues.filter(i => i.severity === 'warn').length;

  return (
    <footer className="h-6 shrink-0 px-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 relative">
      <div className="flex items-center gap-3 font-mono">
        <span>节点地图-KOKA {APP_VERSION}</span>
        <span>画布 {project.canvases.length}</span>
        <span>节点 {totalNodes}</span>
        {totalGroups > 0 && <span>分组 {totalGroups}</span>}
        <span>连线 {totalEdges}</span>
        <button
          type="button"
          onClick={onToggleAutoSave}
          className={`hidden sm:inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-100 ${
            autoSaveEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
          }`}
          title="点击切换自动保存（改动后 1.5s 落盘/存草稿）"
        >
          <span>{autoSaveEnabled ? '自动保存: 开' : '自动保存: 关'}</span>
          {lastSavedAt && <span className="opacity-80">({lastSavedAt})</span>}
        </button>
        {agentBridgeActive && (
          <button
            type="button"
            onClick={onOpenAgentSettings}
            className="hidden md:inline-flex items-center gap-1 text-indigo-500 dark:text-indigo-400 hover:underline"
            title="本地目录信箱桥接监听中（.agent_bridge/inbox）"
          >
            <span>Agent 信箱: 开</span>
            {lastAgentSyncAt && <span className="opacity-80">({lastAgentSyncAt})</span>}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className="flex items-center gap-1.5 hover:text-slate-800 dark:hover:text-slate-100"
      >
        {issues.length === 0 ? (
          <>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            <span className="text-emerald-600 dark:text-emerald-400">结构体检正常</span>
          </>
        ) : (
          <>
            <AlertTriangle className={`w-3.5 h-3.5 ${errorCount > 0 ? 'text-red-400' : 'text-amber-400'}`} />
            <span className={errorCount > 0 ? 'text-red-400' : 'text-amber-400'}>
              体检：{errorCount} 错误 / {warnCount} 警告
            </span>
          </>
        )}
      </button>

      {open && (
        <div className="absolute bottom-7 right-3 z-40 w-80 max-h-64 overflow-y-auto rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl p-2 space-y-1">
          <div className="flex items-center justify-between px-2 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-200">
            <span>实时结构体检 ({issues.length})</span>
            <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-200">
              <X className="w-3 h-3" />
            </button>
          </div>
          {issues.length === 0 ? (
            <div className="text-center text-[11px] text-emerald-500 py-4">全部画布结构完整</div>
          ) : (
            issues.map(issue => (
              <button
                key={issue.id}
                type="button"
                disabled={!issue.nodeId}
                onClick={() => {
                  onJumpToIssue(issue);
                  setOpen(false);
                }}
                className="w-full px-2 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left flex items-start gap-1.5 disabled:opacity-60"
              >
                <AlertTriangle className={`w-3 h-3 mt-0.5 shrink-0 ${issue.severity === 'error' ? 'text-red-400' : 'text-amber-400'}`} />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] text-indigo-500 dark:text-indigo-400">
                    {issue.shortId ?? issue.canvasName}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">{issue.message}</div>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </footer>
  );
};
