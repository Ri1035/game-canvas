import React, { memo, useState } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import { FolderKanban } from 'lucide-react';
import type { GameNode } from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import { DEFAULT_GROUP_HEIGHT, DEFAULT_GROUP_WIDTH } from '../utils/groupUtils';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(99, 102, 241, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const CanvasGroupNode: React.FC<NodeProps<GameNode>> = memo(({ id, data, selected }) => {
  const { project, selectedNodeId, updateNodeMeta, pushHistory, resizeNode } = useProjectStore();
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(data.title);
  const [liveSize, setLiveSize] = useState<{ width: number; height: number } | null>(null);

  const activeCanvas = project.canvases.find(c => c.id === project.activeCanvasId);
  const memberCount = (activeCanvas?.nodes ?? []).filter(n => n.parentId === id).length;
  const selfNode = activeCanvas?.nodes.find(n => n.id === id);

  const isSelected = Boolean(selected || selectedNodeId === id);
  const accent = data.groupColor || '#6366f1';

  const persistedWidth = typeof selfNode?.style?.width === 'number' ? selfNode.style.width : DEFAULT_GROUP_WIDTH;
  const persistedHeight = typeof selfNode?.style?.height === 'number' ? selfNode.style.height : DEFAULT_GROUP_HEIGHT;

  const commitTitle = () => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== data.title) {
      updateNodeMeta(id, { title: trimmed });
    }
    setEditingTitle(false);
  };

  return (
    <div
      style={{
        width: liveSize?.width ?? persistedWidth,
        height: liveSize?.height ?? persistedHeight,
        borderColor: isSelected ? accent : hexToRgba(accent, 0.52),
        backgroundColor: hexToRgba(accent, isSelected ? 0.1 : 0.065),
        boxShadow: isSelected ? `0 0 0 2px ${hexToRgba(accent, 0.25)}` : undefined
      }}
      className={`rounded-2xl border-2 transition-colors flex flex-col select-none ${
        isSelected ? 'border-solid' : 'border-dashed'
      }`}
    >
      <NodeResizer
        isVisible={isSelected}
        minWidth={260}
        minHeight={180}
        maxWidth={2400}
        maxHeight={1800}
        lineStyle={{ borderColor: accent }}
        handleStyle={{ backgroundColor: accent }}
        onResizeStart={() => {
          pushHistory();
          setLiveSize({ width: persistedWidth, height: persistedHeight });
        }}
        onResize={(_e, params) => {
          setLiveSize({
            width: Math.round(params.width),
            height: Math.round(params.height)
          });
        }}
        onResizeEnd={(_e, params) => {
          setLiveSize(null);
          resizeNode(
            id,
            {
              width: Math.round(params.width),
              height: Math.round(params.height),
              x: Math.round(params.x),
              y: Math.round(params.y)
            },
            false
          );
        }}
      />

      {/* Group Header Bar */}
      <div
        style={{
          borderBottomColor: hexToRgba(accent, 0.25),
          backgroundColor: hexToRgba(accent, 0.14)
        }}
        className="h-10 px-3 rounded-t-[14px] border-b flex items-center justify-between gap-2 shrink-0"
        onDoubleClick={e => {
          e.stopPropagation();
          setDraftTitle(data.title);
          setEditingTitle(true);
        }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <FolderKanban className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
          <span
            className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded shrink-0"
            style={{ backgroundColor: hexToRgba(accent, 0.2), color: accent }}
          >
            {data.shortId}
          </span>
          {editingTitle ? (
            <input
              type="text"
              autoFocus
              value={draftTitle}
              onChange={e => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={e => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') setEditingTitle(false);
              }}
              onClick={e => e.stopPropagation()}
              className="nodrag flex-1 min-w-0 px-1.5 py-0.5 rounded text-xs font-bold bg-white dark:bg-[#0d1117] border border-indigo-500 text-slate-900 dark:text-slate-100 focus:outline-none"
            />
          ) : (
            <span
              className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate"
              title="双击直接重命名分组框"
            >
              {data.title}
            </span>
          )}
        </div>

        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/75 dark:bg-[#0d1117]/75 text-slate-600 dark:text-slate-300 border border-slate-300/60 dark:border-slate-700/80 shrink-0">
          {memberCount} 节点
        </span>
      </div>

      {/* Subtle empty hint inside group container */}
      {memberCount === 0 && (
        <div className="flex-1 flex items-center justify-center pointer-events-none px-4 text-center">
          <span className="text-[11px] text-slate-500/75 dark:text-slate-400/70">
            将任意节点拖入此分组框即可自动归组，拖出边框即可移出分组
          </span>
        </div>
      )}
    </div>
  );
});

CanvasGroupNode.displayName = 'CanvasGroupNode';
