import React, { useEffect, useRef } from 'react';
import {
  CheckSquare,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Crosshair,
  FolderKanban,
  GitBranch,
  LayoutGrid,
  Lock,
  Maximize2,
  Pin,
  Plus,
  RotateCcw,
  Trash2,
  Ungroup,
  Unlock
} from 'lucide-react';
import { EDGE_TEMPLATES, NODE_TYPE_META, type GameEdge, type GameNode } from '../types/schema';
import { NODE_TEMPLATES } from '../templates/starterTemplates';
import { isGroupNode } from '../utils/groupUtils';

export type ContextMenuTarget =
  | { kind: 'pane'; screenX: number; screenY: number; flowPos: { x: number; y: number } }
  | { kind: 'node'; screenX: number; screenY: number; node: GameNode }
  | { kind: 'edge'; screenX: number; screenY: number; edge: GameEdge };

interface ContextMenuProps {
  target: ContextMenuTarget;
  isPinned: boolean;
  canPasteNodes?: boolean;
  onClose: () => void;
  onAddNode: (templateId: string, pos: { x: number; y: number }) => void;
  onAddGroup: (pos: { x: number; y: number }) => void;
  onPasteNodesAt?: (pos: { x: number; y: number }) => void;
  onSelectAll?: () => void;
  onCopyNode?: (nodeId: string) => void;
  onDuplicateNode?: (nodeId: string) => void;
  onWrapInGroup: (nodeId: string) => void;
  onDetachFromGroup: (nodeId: string) => void;
  onFitGroup: (groupId: string) => void;
  onUngroup: (groupId: string) => void;
  onAutoLayout: () => void;
  onFitView: () => void;
  onAddCanvas: () => void;
  onInspectNode: (nodeId: string) => void;
  onCopyShortId: (shortId: string) => void;
  onToggleLock: (nodeId: string, locked: boolean) => void;
  onTogglePin: (nodeId: string) => void;
  onTraceNode: (nodeId: string) => void;
  onResetNodeSize: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onFocusNode: (nodeId: string) => void;
  onUpdateEdgeTemplate: (edgeId: string, templateId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  target,
  isPinned,
  canPasteNodes = false,
  onClose,
  onAddNode,
  onAddGroup,
  onPasteNodesAt,
  onSelectAll,
  onCopyNode,
  onDuplicateNode,
  onWrapInGroup,
  onDetachFromGroup,
  onFitGroup,
  onUngroup,
  onAutoLayout,
  onFitView,
  onAddCanvas,
  onInspectNode,
  onCopyShortId,
  onToggleLock,
  onTogglePin,
  onTraceNode,
  onResetNodeSize,
  onDeleteNode,
  onFocusNode,
  onUpdateEdgeTemplate,
  onDeleteEdge
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [onClose]);

  const left = Math.min(target.screenX, Math.max(8, window.innerWidth - 220));
  const top = Math.min(target.screenY, Math.max(8, window.innerHeight - 360));

  const itemCls =
    'w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center gap-2 hover:bg-indigo-500/15 text-slate-700 dark:text-slate-200 transition-colors';
  const dangerCls =
    'w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center gap-2 hover:bg-red-500/15 text-red-600 dark:text-red-400 font-medium transition-colors';

  return (
    <div
      ref={menuRef}
      style={{ left, top }}
      onContextMenu={e => e.preventDefault()}
      className="fixed z-50 w-52 rounded-xl bg-white/95 dark:bg-[#161b22]/95 backdrop-blur border border-slate-300 dark:border-slate-700 shadow-2xl p-1.5 space-y-0.5"
    >
      {target.kind === 'pane' && (
        <>
          <div className="px-2 py-1 text-[10px] font-semibold text-slate-400">在此处新建节点</div>
          {NODE_TEMPLATES.slice(0, 6).map(tpl => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                onAddNode(tpl.id, target.flowPos);
                onClose();
              }}
              className={itemCls}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: NODE_TYPE_META[tpl.category].color }}
              />
              <span className="truncate">{tpl.name}</span>
            </button>
          ))}
          <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
          {canPasteNodes && onPasteNodesAt && (
            <button
              type="button"
              onClick={() => {
                onPasteNodesAt(target.flowPos);
                onClose();
              }}
              className={itemCls}
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-emerald-500" /> 在此处粘贴节点 (Ctrl+V)
            </button>
          )}
          {onSelectAll && (
            <button
              type="button"
              onClick={() => {
                onSelectAll();
                onClose();
              }}
              className={itemCls}
            >
              <CheckSquare className="w-3.5 h-3.5 text-indigo-400" /> 全选当前画布 (Ctrl+A)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onAddGroup(target.flowPos);
              onClose();
            }}
            className={itemCls}
          >
            <FolderKanban className="w-3.5 h-3.5 text-indigo-400" /> 在此处新建分组框
          </button>
          <button
            type="button"
            onClick={() => {
              onAutoLayout();
              onClose();
            }}
            className={itemCls}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-cyan-500" /> 一键自动排版
          </button>
          <button
            type="button"
            onClick={() => {
              onFitView();
              onClose();
            }}
            className={itemCls}
          >
            <Maximize2 className="w-3.5 h-3.5 text-slate-400" /> 适应画布视图
          </button>
          <button
            type="button"
            onClick={() => {
              onAddCanvas();
              onClose();
            }}
            className={itemCls}
          >
            <Plus className="w-3.5 h-3.5 text-indigo-400" /> 新建独立画布
          </button>
        </>
      )}

      {target.kind === 'node' && isGroupNode(target.node) && (
        <>
          <div className="px-2 py-1 text-[10px] font-mono font-bold text-indigo-500 dark:text-indigo-400 truncate">
            分组 · {target.node.data.title}
          </div>
          <button
            type="button"
            onClick={() => {
              onInspectNode(target.node.id);
              onClose();
            }}
            className={itemCls}
          >
            <FolderKanban className="w-3.5 h-3.5 text-indigo-400" /> 编辑分组名称与配色
          </button>
          <button
            type="button"
            onClick={() => {
              onFitGroup(target.node.id);
              onClose();
            }}
            className={itemCls}
          >
            <Maximize2 className="w-3.5 h-3.5 text-cyan-400" /> 自适应包络组内节点
          </button>
          {onCopyNode && (
            <button
              type="button"
              onClick={() => {
                onCopyNode(target.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <Copy className="w-3.5 h-3.5 text-slate-400" /> 复制整组与成员 (Ctrl+C)
            </button>
          )}
          {onDuplicateNode && (
            <button
              type="button"
              onClick={() => {
                onDuplicateNode(target.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <CopyPlus className="w-3.5 h-3.5 text-cyan-400" /> 原地复制整组 (Ctrl+D)
            </button>
          )}
          <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
          <button
            type="button"
            onClick={() => {
              onUngroup(target.node.id);
              onClose();
            }}
            className={dangerCls}
          >
            <Ungroup className="w-3.5 h-3.5" /> 解散分组（保留节点）
          </button>
        </>
      )}

      {target.kind === 'node' && !isGroupNode(target.node) && (
        <>
          <div className="px-2 py-1 text-[10px] font-mono font-bold text-indigo-500 dark:text-indigo-400 truncate">
            {target.node.data.shortId} · {target.node.data.title}
          </div>
          <button
            type="button"
            onClick={() => {
              onInspectNode(target.node.id);
              onClose();
            }}
            className={itemCls}
          >
            <Crosshair className="w-3.5 h-3.5 text-indigo-400" /> 检查 / 编辑节点
          </button>
          <button
            type="button"
            onClick={() => {
              onCopyShortId(target.node.data.shortId);
              onClose();
            }}
            className={itemCls}
          >
            <Copy className="w-3.5 h-3.5 text-slate-400" /> 复制引用 @{target.node.data.shortId}
          </button>
          {onCopyNode && (
            <button
              type="button"
              onClick={() => {
                onCopyNode(target.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <Copy className="w-3.5 h-3.5 text-emerald-400" /> 复制节点 (Ctrl+C)
            </button>
          )}
          {onDuplicateNode && (
            <button
              type="button"
              onClick={() => {
                onDuplicateNode(target.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <CopyPlus className="w-3.5 h-3.5 text-cyan-400" /> 原地创建副本 (Ctrl+D)
            </button>
          )}
          {target.node.parentId ? (
            <button
              type="button"
              onClick={() => {
                onDetachFromGroup(target.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <Ungroup className="w-3.5 h-3.5 text-amber-400" /> 移出当前分组
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onWrapInGroup(target.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <FolderKanban className="w-3.5 h-3.5 text-indigo-400" /> 套入新分组框
            </button>
          )}
          {!target.node.data.portalTarget && (
            <button
              type="button"
              onClick={() => {
                onToggleLock(target.node.id, !target.node.data.locked);
                onClose();
              }}
              className={itemCls}
            >
              {target.node.data.locked ? (
                <>
                  <Unlock className="w-3.5 h-3.5 text-rose-400" /> 解除红线锁定
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-rose-400" /> 锁定为红线规格
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onTogglePin(target.node.id);
              onClose();
            }}
            className={itemCls}
          >
            <Pin className="w-3.5 h-3.5 text-amber-400" /> {isPinned ? '取消悬浮钉选' : '钉选为参考窗'}
          </button>
          <button
            type="button"
            onClick={() => {
              onTraceNode(target.node.id);
              onClose();
            }}
            className={itemCls}
          >
            <GitBranch className="w-3.5 h-3.5 text-cyan-400" /> 追踪上下游影响链
          </button>
          {(typeof target.node.style?.width === 'number' || typeof target.node.style?.height === 'number') && (
            <button
              type="button"
              onClick={() => {
                onResetNodeSize(target.node.id);
                onClose();
              }}
              className={itemCls}
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" /> 恢复默认尺寸
            </button>
          )}
          <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
          <button
            type="button"
            onClick={() => {
              onDeleteNode(target.node.id);
              onClose();
            }}
            className={dangerCls}
          >
            <Trash2 className="w-3.5 h-3.5" /> 删除节点 (Delete)
          </button>
        </>
      )}

      {target.kind === 'edge' && (
        <>
          <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 truncate">
            连线：{target.edge.label ? String(target.edge.label) : '无标签'}
          </div>
          <button
            type="button"
            onClick={() => {
              onFocusNode(target.edge.source);
              onClose();
            }}
            className={itemCls}
          >
            <Crosshair className="w-3.5 h-3.5 text-cyan-400" /> 定位起点节点
          </button>
          <button
            type="button"
            onClick={() => {
              onFocusNode(target.edge.target);
              onClose();
            }}
            className={itemCls}
          >
            <Crosshair className="w-3.5 h-3.5 text-amber-400" /> 定位终点节点
          </button>
          <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
          <div className="px-2 py-0.5 text-[10px] text-slate-400">切换连线模板</div>
          {EDGE_TEMPLATES.map(tpl => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                onUpdateEdgeTemplate(target.edge.id, tpl.id);
                onClose();
              }}
              className={itemCls}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: tpl.color }} />
              <span>{tpl.label}</span>
            </button>
          ))}
          <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
          <button
            type="button"
            onClick={() => {
              onDeleteEdge(target.edge.id);
              onClose();
            }}
            className={dangerCls}
          >
            <Trash2 className="w-3.5 h-3.5" /> 删除连线 (Delete)
          </button>
        </>
      )}
    </div>
  );
};
