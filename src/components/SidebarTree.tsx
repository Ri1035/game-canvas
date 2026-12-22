import React, { useState } from 'react';
import { Bookmark, FolderKanban, FolderTree, GripVertical, Layers, PanelLeftClose, Plus, Trash2 } from 'lucide-react';
import { NODE_TYPE_META } from '../types/schema';
import { NODE_TEMPLATES } from '../templates/starterTemplates';
import { useProjectStore } from '../store/useProjectStore';

export const KOKA_DND_MIME = 'application/x-koka-template';

export type SidebarDragPayload =
  | { kind: 'group' }
  | { kind: 'template'; id: string }
  | { kind: 'custom'; id: string };

interface SidebarTreeProps {
  onCollapse?: () => void;
  onRequestDeleteCanvas?: (canvasId: string, canvasName: string) => void;
  onNodeCreated?: (nodeId: string) => void;
}

export const SidebarTree: React.FC<SidebarTreeProps> = ({
  onCollapse,
  onRequestDeleteCanvas,
  onNodeCreated
}) => {
  const {
    project,
    setActiveCanvas,
    addCanvas,
    renameCanvas,
    deleteCanvas,
    addNodeFromTemplate,
    addGroupNode,
    customTemplates,
    addNodeFromCustomTemplate,
    deleteCustomTemplate
  } = useProjectStore();

  const [editingCanvasId, setEditingCanvasId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const startDrag = (e: React.DragEvent, payload: SidebarDragPayload) => {
    const serialized = JSON.stringify(payload);
    e.dataTransfer.setData(KOKA_DND_MIME, serialized);
    e.dataTransfer.setData('text/plain', serialized);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <aside className="w-56 xl:w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] flex flex-col overflow-hidden">
      {/* Multi-canvas directory tree */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            <FolderTree className="w-3.5 h-3.5 text-indigo-400" />
            <span>画布目录树</span>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => addCanvas()}
              title="新建独立画布"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-indigo-400"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            {onCollapse && (
              <button
                type="button"
                onClick={onCollapse}
                title="收起左侧栏 (Ctrl+B)"
                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-200"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1 max-h-56 overflow-y-auto">
          {project.canvases.map(canvas => {
            const active = canvas.id === project.activeCanvasId;
            return (
              <div
                key={canvas.id}
                onClick={() => setActiveCanvas(canvas.id)}
                onDoubleClick={() => {
                  setEditingCanvasId(canvas.id);
                  setDraftName(canvas.name);
                }}
                className={`group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                  active
                    ? 'bg-indigo-600/20 text-indigo-400 font-semibold border border-indigo-500/40'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {editingCanvasId === canvas.id ? (
                  <input
                    autoFocus
                    type="text"
                    value={draftName}
                    onChange={e => setDraftName(e.target.value)}
                    onBlur={() => {
                      if (draftName.trim()) renameCanvas(canvas.id, draftName.trim());
                      setEditingCanvasId(null);
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        if (draftName.trim()) renameCanvas(canvas.id, draftName.trim());
                        setEditingCanvasId(null);
                      } else if (e.key === 'Escape') {
                        setEditingCanvasId(null);
                      }
                    }}
                    className="w-full bg-transparent focus:outline-none border-b border-indigo-400"
                  />
                ) : (
                  <span className="truncate flex items-center gap-1.5">
                    <Layers className="w-3 h-3 shrink-0 opacity-70" />
                    {canvas.name}
                  </span>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[10px] font-mono opacity-60">{canvas.nodes.length}</span>
                  {project.canvases.length > 1 && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        if (onRequestDeleteCanvas) {
                          onRequestDeleteCanvas(canvas.id, canvas.name);
                        } else {
                          deleteCanvas(canvas.id);
                        }
                      }}
                      className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-400 p-0.5"
                      title="删除画布"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Node Templates Palette */}
      <div className="p-3 flex-1 overflow-y-auto">
        <button
          type="button"
          draggable
          onDragStart={e => startDrag(e, { kind: 'group' })}
          onClick={() => {
            const grp = addGroupNode();
            onNodeCreated?.(grp.id);
          }}
          className="group w-full mb-3 px-2.5 py-2 rounded-lg border border-dashed border-indigo-400/70 dark:border-indigo-500/60 bg-indigo-500/[0.06] hover:bg-indigo-500/15 text-left transition-all flex items-center gap-2 cursor-grab active:cursor-grabbing"
          title="点击添加，或直接拖拽到画布任意位置放置分组框"
        >
          <FolderKanban className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 truncate">新建画布分组框</div>
            <div className="text-[10px] text-slate-400 truncate">GRP · 点击或拖入画布放点</div>
          </div>
          <GripVertical className="w-3 h-3 text-indigo-400/50 group-hover:text-indigo-400 shrink-0" />
        </button>

        <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
          节点快捷模版（点击或拖拽放点）
        </div>
        <div className="space-y-1.5">
          {NODE_TEMPLATES.map(tpl => {
            const meta = NODE_TYPE_META[tpl.category];
            return (
              <button
                key={tpl.id}
                type="button"
                draggable
                onDragStart={e => startDrag(e, { kind: 'template', id: tpl.id })}
                onClick={() => {
                  const created = addNodeFromTemplate(tpl.id);
                  onNodeCreated?.(created.id);
                }}
                className="group w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-indigo-500/60 bg-slate-50 dark:bg-[#0d1117] hover:bg-indigo-500/10 text-left transition-all flex items-center gap-2 cursor-grab active:cursor-grabbing"
                title={`点击添加，或直接拖拽「${tpl.name}」到画布指定位置`}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">{tpl.name}</div>
                  <div className="text-[10px] text-slate-400 truncate">{meta.prefix} · {meta.label}</div>
                </div>
                <GripVertical className="w-3 h-3 text-slate-400/40 group-hover:text-indigo-400 shrink-0" />
              </button>
            );
          })}
        </div>

        {/* User-saved Custom Templates */}
        <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
            <Bookmark className="w-3.5 h-3.5 text-amber-400" />
            <span>我的自定义模版</span>
          </div>
          {customTemplates.length === 0 ? (
            <div className="text-[11px] text-slate-400 leading-relaxed px-1">
              选中任意节点并在右侧点击「存为模版」，即可跨项目复用。
            </div>
          ) : (
            <div className="space-y-1.5">
              {customTemplates.map(tpl => {
                const meta = NODE_TYPE_META[tpl.category];
                return (
                  <div
                    key={tpl.id}
                    draggable
                    onDragStart={e => startDrag(e, { kind: 'custom', id: tpl.id })}
                    className="group w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-500/60 bg-slate-50 dark:bg-[#0d1117] hover:bg-amber-500/10 transition-all flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const created = addNodeFromCustomTemplate(tpl.id);
                        if (created) onNodeCreated?.(created.id);
                      }}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">{tpl.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {meta.prefix} · {tpl.blocks.length} 块 / {tpl.ports.length} 口
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCustomTemplate(tpl.id)}
                      className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-400 p-1 shrink-0"
                      title="删除自定义模版"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
