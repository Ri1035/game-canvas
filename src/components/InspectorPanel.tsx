import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  FileText,
  FolderKanban,
  Lock,
  Maximize2,
  Pin,
  Plus,
  RotateCcw,
  Table2,
  Trash2,
  Ungroup,
  Unlock,
  Upload
} from 'lucide-react';
import {
  DEV_STATUS_META,
  NODE_TYPE_META,
  type DevStatus,
  type NodeCategory
} from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import { fsAdapter } from '../adapters/fsAdapter';
import { findReferencingPortals } from '../utils/graphAnalysis';
import { GROUP_COLOR_PRESETS, isGroupNode } from '../utils/groupUtils';
import { EdgeInspector, InspectorBlockList, PortalNodeInspector } from './InspectorSubViews';

interface InspectorPanelProps {
  onOpenTableModal: (nodeId: string, blockId: string) => void;
  onOpenMarkdownModal: (nodeId: string, blockId: string) => void;
  onFocusNode: (nodeId: string) => void;
  onJumpToCanvasNode: (canvasId: string, nodeId: string) => void;
  onJumpToShortId: (shortId: string) => void;
  onTogglePin: (canvasId: string, nodeId: string) => void;
  onRequestDeleteNode: (nodeId: string) => void;
  focusedBlockId?: string | null;
  focusTitleNodeId?: string | null;
  onConsumedTitleFocus?: () => void;
  isWideDrawer?: boolean;
  isPinned: boolean;
  onNotify: (msg: string) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  onOpenTableModal,
  onOpenMarkdownModal,
  onFocusNode,
  onJumpToCanvasNode,
  onJumpToShortId,
  onTogglePin,
  onRequestDeleteNode,
  focusedBlockId,
  focusTitleNodeId,
  onConsumedTitleFocus,
  isWideDrawer = false,
  isPinned,
  onNotify
}) => {
  const {
    project,
    projectDir,
    selectedNodeId,
    selectedEdgeId,
    updateNodeMeta,
    resetNodeSize,
    assignNodeToGroup,
    ungroupNode,
    fitGroupToChildren,
    addBlock,
    updateBlock,
    moveBlock,
    duplicateBlock,
    deleteBlock,
    addPort,
    deletePort,
    updateEdge,
    deleteEdge,
    saveNodeAsTemplate,
    createPortalNode
  } = useProjectStore();

  const [newPortLabel, setNewPortLabel] = useState('');
  const [newPortSide, setNewPortSide] = useState<'in' | 'out'>('out');
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplNameDraft, setTplNameDraft] = useState('');
  const [portalTargetCanvas, setPortalTargetCanvas] = useState('');
  const [metaCollapsed, setMetaCollapsed] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!focusTitleNodeId || focusTitleNodeId !== selectedNodeId) return;
    setMetaCollapsed(false);
    const t = window.setTimeout(() => {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
      onConsumedTitleFocus?.();
    }, 30);
    return () => window.clearTimeout(t);
  }, [focusTitleNodeId, onConsumedTitleFocus, selectedNodeId]);

  const activeCanvas = project.canvases.find(c => c.id === project.activeCanvasId);
  const selectedNode = activeCanvas?.nodes.find(n => n.id === selectedNodeId) ?? null;
  const selectedEdge = activeCanvas?.edges.find(e => e.id === selectedEdgeId) ?? null;
  const nodeMap = useMemo(
    () => new Map((activeCanvas?.nodes ?? []).map(n => [n.id, n])),
    [activeCanvas?.nodes]
  );

  const referencingPortals = useMemo(
    () =>
      selectedNode && !selectedNode.data.portalTarget
        ? findReferencingPortals(project, project.activeCanvasId, selectedNode.id)
        : [],
    [project, selectedNode]
  );

  const handleImageFile = async (nodeId: string, file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        const saved = await fsAdapter.saveImageAsset(projectDir, file.name, dataUrl);
        addBlock(nodeId, 'image', {
          filename: file.name,
          src: saved.src,
          assetPath: saved.assetPath,
          description: '',
          collapsed: false,
          previewSize: 'md'
        });
        if (!saved.storedOnDisk && fsAdapter.isDesktop()) {
          onNotify('当前未绑定项目目录，图片暂以内联方式预览；选择目录后新贴图片将归档至 assets/');
        }
      } catch (err) {
        onNotify(`图片保存失败：${String(err)}`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePasteImage = async (e: React.ClipboardEvent, nodeId: string) => {
    const items = Array.from(e.clipboardData.items);
    const imgItem = items.find(i => i.type.startsWith('image/'));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    const ext = file.type.split('/')[1]?.replace('+xml', '') || 'png';
    const namedFile = new File([file], `pasted_${Date.now()}.${ext}`, { type: file.type });
    await handleImageFile(nodeId, namedFile);
  };

  if (selectedEdge) {
    return (
      <EdgeInspector
        edge={selectedEdge}
        nodeMap={nodeMap}
        onFocusNode={onFocusNode}
        onUpdateEdge={updateEdge}
        onDeleteEdge={deleteEdge}
      />
    );
  }

  if (!selectedNode) {
    return (
      <aside className="flex-1 min-h-0 p-5 flex flex-col justify-center items-center text-center text-slate-400 text-xs gap-2">
        <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">属性检查器 (Inspector)</div>
        <p>点击画布中的任意节点或连线，在这里编辑长文本、表格、图片、端口和开发状态。</p>
        <p className="text-[11px] opacity-80">提示：空白处 Ctrl+V 可智能粘贴图片、TSV 表格或文本节点。</p>
      </aside>
    );
  }

  const { data } = selectedNode;
  const otherCanvases = project.canvases.filter(c => c.id !== project.activeCanvasId);
  const canvasGroups = (activeCanvas?.nodes ?? []).filter(isGroupNode);

  if (isGroupNode(selectedNode)) {
    const members = (activeCanvas?.nodes ?? []).filter(n => n.parentId === selectedNode.id && !isGroupNode(n));
    const accent = data.groupColor || GROUP_COLOR_PRESETS[0].color;
    return (
      <aside className="flex-1 min-h-0 p-4 flex flex-col gap-4 overflow-y-auto text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono font-bold" style={{ color: accent }}>
            <FolderKanban className="w-4 h-4 shrink-0" />
            <span>画布分组框 · {data.shortId}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              ungroupNode(selectedNode.id);
              onNotify(`已解散分组「${data.title}」（组内节点位置已保留，可 Ctrl+Z 撤销）`);
            }}
            className="text-xs px-2 py-1 rounded bg-red-500/10 hover:bg-red-500/20 text-red-500 dark:text-red-400 flex items-center gap-1 font-medium shrink-0"
            title="解散分组框并保留内部所有节点"
          >
            <Ungroup className="w-3.5 h-3.5" /> 解散分组
          </button>
        </div>

        <div className="space-y-2.5">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">分组名称</label>
            <input
              ref={titleInputRef}
              type="text"
              value={data.title}
              onChange={e => updateNodeMeta(selectedNode.id, { title: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">分组主题配色</label>
            <div className="grid grid-cols-3 gap-1.5">
              {GROUP_COLOR_PRESETS.map(preset => {
                const active = accent.toLowerCase() === preset.color.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateNodeMeta(selectedNode.id, { groupColor: preset.color })}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 transition-colors ${
                      active
                        ? 'border-indigo-500 bg-indigo-500/15 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1117] hover:border-slate-400'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: preset.color }} />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {members.length > 0 && (
            <button
              type="button"
              onClick={() => {
                fitGroupToChildren(selectedNode.id);
                onNotify('已按成员节点自适应收紧分组边框（可 Ctrl+Z 撤销）');
              }}
              className="w-full py-1.5 rounded-lg bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/40 text-indigo-500 dark:text-indigo-300 text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Maximize2 className="w-3.5 h-3.5" /> 自适应包络组内节点
            </button>
          )}
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-[11px] font-semibold text-slate-400">
            组内成员节点（{members.length}）
          </div>
          {members.length === 0 ? (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 leading-relaxed">
              将画布上的任意节点拖进分组框内松手，或在节点属性中指定所属分组即可加入。
            </div>
          ) : (
            <div className="space-y-1.5">
              {members.map(m => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => onFocusNode(m.id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left hover:text-indigo-400"
                  >
                    <span className="font-mono text-[10px] font-bold text-indigo-500 dark:text-indigo-400 shrink-0">
                      {m.data.shortId}
                    </span>
                    <span className="truncate">{m.data.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      assignNodeToGroup(m.id, null);
                      onNotify(`已将 ${m.data.shortId} 移出分组`);
                    }}
                    className="text-[10px] px-1.5 py-0.5 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/10 shrink-0"
                    title="移出当前分组"
                  >
                    移出
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    );
  }

  if (data.portalTarget) {
    return (
      <PortalNodeInspector
        node={selectedNode}
        project={project}
        onJumpToCanvasNode={onJumpToCanvasNode}
        onDeleteNode={onRequestDeleteNode}
      />
    );
  }

  const incomingEdges = (activeCanvas?.edges ?? []).filter(e => e.target === selectedNode.id);
  const outgoingEdges = (activeCanvas?.edges ?? []).filter(e => e.source === selectedNode.id);

  const handleDeleteSelectedNode = () => {
    onRequestDeleteNode(selectedNode.id);
  };

  return (
    <aside
      className="flex-1 min-h-0 p-4 flex flex-col gap-4 overflow-y-auto"
      onPaste={e => handlePasteImage(e, selectedNode.id)}
    >
      <div className="flex items-center justify-between gap-2">
        <input
          type="text"
          value={data.shortId}
          onChange={e => updateNodeMeta(selectedNode.id, { shortId: e.target.value })}
          title="短 ID（导出锚点）"
          className="w-28 px-2 py-0.5 rounded text-xs font-mono font-bold text-indigo-500 dark:text-indigo-400 bg-slate-100 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
        />
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMetaCollapsed(prev => !prev)}
            className={`text-[11px] px-1.5 py-0.5 rounded border flex items-center gap-0.5 transition-colors ${
              metaCollapsed
                ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 font-medium'
                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-indigo-400'
            }`}
            title={metaCollapsed ? '展开上方节点属性与添加块工具栏' : '折叠上方节点属性，释放更多正文写作高度'}
          >
            {metaCollapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            <span>{metaCollapsed ? '展开属性' : '精简头部'}</span>
          </button>
          <button
            type="button"
            onClick={() => updateNodeMeta(selectedNode.id, { locked: !data.locked })}
            className={`text-xs flex items-center gap-0.5 ${
              data.locked ? 'text-rose-500 dark:text-rose-400 font-semibold' : 'text-slate-400 hover:text-rose-400'
            }`}
            title={data.locked ? '解除红线锁定' : '锁定为红线规格（保护不被助手覆盖或删除）'}
          >
            {data.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onTogglePin(project.activeCanvasId, selectedNode.id)}
            className={`text-xs flex items-center gap-0.5 ${
              isPinned ? 'text-amber-500 dark:text-amber-400 font-semibold' : 'text-slate-400 hover:text-amber-400'
            }`}
            title={isPinned ? '取消悬浮钉选' : '钉选为左下角悬浮参考窗'}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setTplNameDraft(data.title);
              setSavingTpl(prev => !prev);
            }}
            className="text-xs text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
            title="存为可复用的自定义模版（不含图片）"
          >
            <BookmarkPlus className="w-3.5 h-3.5" /> 模版
          </button>
          <button
            type="button"
            onClick={handleDeleteSelectedNode}
            className="text-xs px-1.5 py-0.5 rounded bg-red-500/10 hover:bg-red-500/20 text-red-500 dark:text-red-400 flex items-center gap-0.5 font-medium"
            title="删除节点 (Delete)"
          >
            <Trash2 className="w-3 h-3" /> 删除
          </button>
        </div>
      </div>

      {savingTpl && (
        <div className="flex gap-1.5 p-2 rounded-lg bg-amber-500/10 border border-amber-500/30">
          <input
            type="text"
            autoFocus
            value={tplNameDraft}
            onChange={e => setTplNameDraft(e.target.value)}
            placeholder="输入模版名称..."
            className="flex-1 min-w-0 px-2 py-1 rounded text-xs bg-white dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-amber-500"
            onKeyDown={async e => {
              if (e.key === 'Enter') {
                const tpl = await saveNodeAsTemplate(selectedNode.id, tplNameDraft);
                if (tpl) onNotify(`已保存自定义模版：${tpl.name}`);
                setSavingTpl(false);
              }
            }}
          />
          <button
            type="button"
            onClick={async () => {
              const tpl = await saveNodeAsTemplate(selectedNode.id, tplNameDraft);
              if (tpl) onNotify(`已保存自定义模版：${tpl.name}`);
              setSavingTpl(false);
            }}
            className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold shrink-0"
          >
            保存
          </button>
        </div>
      )}

      {metaCollapsed ? (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100/80 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: NODE_TYPE_META[data.category]?.color ?? '#6366f1' }}
            />
            <span className="font-semibold truncate">{data.title}</span>
            <span className="text-[10px] text-slate-400 shrink-0">
              · {DEV_STATUS_META[data.status]?.label ?? data.status}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => addBlock(selectedNode.id, 'markdown')}
              className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 hover:bg-indigo-500/20 text-[10px]"
              title="新增文本块"
            >
              +文本
            </button>
            <button
              type="button"
              onClick={() => addBlock(selectedNode.id, 'table')}
              className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 hover:bg-cyan-500/20 text-[10px]"
              title="新增表格块"
            >
              +表格
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Title & Metadata */}
          <div className={isWideDrawer ? 'grid grid-cols-12 gap-2 items-end' : 'space-y-2.5'}>
            <div className={isWideDrawer ? 'col-span-6' : ''}>
              <label className="block text-[11px] text-slate-400 mb-1">节点标题</label>
              <input
                ref={titleInputRef}
                type="text"
                value={data.title}
                onChange={e => updateNodeMeta(selectedNode.id, { title: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className={isWideDrawer ? 'col-span-6 grid grid-cols-2 gap-2' : 'grid grid-cols-2 gap-2'}>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">节点类型</label>
                <select
                  value={data.category}
                  onChange={e => updateNodeMeta(selectedNode.id, { category: e.target.value as NodeCategory })}
                  className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none"
                >
                  {Object.values(NODE_TYPE_META).map(m => (
                    <option key={m.type} value={m.type} className="bg-white dark:bg-[#161b22]">{m.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">开发状态</label>
                <select
                  value={data.status}
                  onChange={e => updateNodeMeta(selectedNode.id, { status: e.target.value as DevStatus })}
                  className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none"
                >
                  {Object.entries(DEV_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k} className="bg-white dark:bg-[#161b22]">{v.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {canvasGroups.length > 0 && (
            <div className="flex items-center gap-2">
              <label className="text-[11px] text-slate-400 shrink-0 flex items-center gap-1">
                <FolderKanban className="w-3 h-3 text-indigo-400" /> 所属分组
              </label>
              <select
                value={selectedNode.parentId ?? ''}
                onChange={e => {
                  const nextGroupId = e.target.value || null;
                  const changed = assignNodeToGroup(selectedNode.id, nextGroupId);
                  if (changed) {
                    const targetGrp = canvasGroups.find(g => g.id === nextGroupId);
                    onNotify(
                      targetGrp
                        ? `已将 ${data.shortId} 归入分组「${targetGrp.data.title}」`
                        : `已将 ${data.shortId} 移出分组`
                    );
                  }
                }}
                className="flex-1 min-w-0 px-2 py-1 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none"
              >
                <option value="" className="bg-white dark:bg-[#161b22]">（无分组）</option>
                {canvasGroups.map(g => (
                  <option key={g.id} value={g.id} className="bg-white dark:bg-[#161b22]">
                    {g.data.shortId} · {g.data.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Add Content Blocks */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-400 mb-2">添加内容块（支持直接 Ctrl+V 贴图）</div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => addBlock(selectedNode.id, 'markdown')}
                className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-500/20 text-[11px] flex items-center justify-center gap-1"
              >
                <FileText className="w-3 h-3" /> 文本
              </button>
              <button
                type="button"
                onClick={() => addBlock(selectedNode.id, 'table')}
                className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-cyan-500/20 text-[11px] flex items-center justify-center gap-1"
              >
                <Table2 className="w-3 h-3" /> 表格
              </button>
              <label className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-pink-500/20 text-[11px] flex items-center justify-center gap-1 cursor-pointer">
                <Upload className="w-3 h-3" /> 图片
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) handleImageFile(selectedNode.id, file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {(typeof selectedNode.style?.width === 'number' || typeof selectedNode.style?.height === 'number') && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 text-[11px]">
              <span className="font-mono text-slate-500 dark:text-slate-400">
                自定义尺寸：{typeof selectedNode.style?.width === 'number' ? `${Math.round(selectedNode.style.width)}px` : '默认宽'} ×{' '}
                {typeof selectedNode.style?.height === 'number' ? `${Math.round(selectedNode.style.height)}px` : '自动高'}
              </span>
              <button
                type="button"
                onClick={() => {
                  resetNodeSize(selectedNode.id);
                  onNotify('已恢复节点默认尺寸（可 Ctrl+Z 撤销）');
                }}
                className="text-indigo-500 dark:text-indigo-400 hover:underline flex items-center gap-1 shrink-0"
              >
                <RotateCcw className="w-3 h-3" /> 恢复默认
              </button>
            </div>
          )}
        </>
      )}

      <InspectorBlockList
        nodeId={selectedNode.id}
        blocks={data.blocks}
        project={project}
        focusedBlockId={focusedBlockId}
        isWideDrawer={isWideDrawer}
        onJumpToShortId={onJumpToShortId}
        onUpdateBlock={updateBlock}
        onMoveBlock={moveBlock}
        onDuplicateBlock={duplicateBlock}
        onDeleteBlock={deleteBlock}
        onOpenTableModal={onOpenTableModal}
        onOpenMarkdownModal={onOpenMarkdownModal}
      />

      {/* Connected Nodes Quick Jump */}
      {(incomingEdges.length > 0 || outgoingEdges.length > 0) && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-400">关联节点快捷跳转</div>
          {incomingEdges.map(e => {
            const src = nodeMap.get(e.source);
            if (!src) return null;
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => onFocusNode(src.id)}
                className="w-full px-2 py-1 rounded bg-slate-100 dark:bg-[#0d1117] hover:bg-cyan-500/15 text-[11px] flex items-center justify-between gap-2 text-left"
              >
                <span className="truncate text-cyan-600 dark:text-cyan-400">
                  ← {src.data.shortId} {src.data.title}
                </span>
                <Crosshair className="w-3 h-3 shrink-0 text-slate-400" />
              </button>
            );
          })}
          {outgoingEdges.map(e => {
            const dst = nodeMap.get(e.target);
            if (!dst) return null;
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => onFocusNode(dst.id)}
                className="w-full px-2 py-1 rounded bg-slate-100 dark:bg-[#0d1117] hover:bg-amber-500/15 text-[11px] flex items-center justify-between gap-2 text-left"
              >
                <span className="truncate text-amber-600 dark:text-amber-400">
                  → {dst.data.shortId} {dst.data.title}
                </span>
                <Crosshair className="w-3 h-3 shrink-0 text-slate-400" />
              </button>
            );
          })}
        </div>
      )}

      {/* Bidirectional Portal Back-links */}
      {referencingPortals.length > 0 && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="text-[11px] font-semibold text-indigo-500 dark:text-indigo-400 flex items-center gap-1">
            <ExternalLink className="w-3 h-3" />
            <span>被以下画布代理引用（{referencingPortals.length}）</span>
          </div>
          {referencingPortals.map(ref => (
            <button
              key={ref.nodeId}
              type="button"
              onClick={() => onJumpToCanvasNode(ref.canvasId, ref.nodeId)}
              className="w-full px-2 py-1 rounded bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 text-[11px] flex items-center justify-between gap-2 text-left"
            >
              <span className="truncate text-indigo-600 dark:text-indigo-300 font-mono">
                {ref.shortId} · {ref.canvasName}
              </span>
              <Crosshair className="w-3 h-3 shrink-0 text-indigo-400" />
            </button>
          ))}
        </div>
      )}

      {/* Cross-canvas portal creation */}
      {otherCanvases.length > 0 && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
            <ExternalLink className="w-3 h-3 text-indigo-400" />
            <span>发送到其他画布（创建同步代理）</span>
          </div>
          <div className="flex gap-1.5">
            <select
              value={portalTargetCanvas || otherCanvases[0].id}
              onChange={e => setPortalTargetCanvas(e.target.value)}
              className="flex-1 min-w-0 px-2 py-1 rounded text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700"
            >
              {otherCanvases.map(c => (
                <option key={c.id} value={c.id} className="bg-white dark:bg-[#161b22]">{c.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const dstId =
                  portalTargetCanvas && otherCanvases.some(c => c.id === portalTargetCanvas)
                    ? portalTargetCanvas
                    : otherCanvases[0].id;
                const created = createPortalNode(project.activeCanvasId, selectedNode.id, dstId);
                if (created) onNotify('已在目标画布创建跨画布代理节点（双击可返回源节点）');
              }}
              className="px-2.5 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-500 dark:text-indigo-300 text-xs shrink-0"
            >
              创建代理
            </button>
          </div>
        </div>
      )}

      {/* Custom Named Ports */}
      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="text-[11px] font-semibold text-slate-400">自定义具名输入 / 输出口</div>
        <div className="flex gap-1.5">
          <select
            value={newPortSide}
            onChange={e => setNewPortSide(e.target.value as 'in' | 'out')}
            className="px-2 py-1 rounded text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700"
          >
            <option value="in" className="bg-white dark:bg-[#161b22]">输入</option>
            <option value="out" className="bg-white dark:bg-[#161b22]">输出</option>
          </select>
          <input
            type="text"
            value={newPortLabel}
            onChange={e => setNewPortLabel(e.target.value)}
            placeholder="端口名（如：开始按钮）"
            className="flex-1 min-w-0 px-2 py-1 rounded text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700"
          />
          <button
            type="button"
            onClick={() => {
              addPort(selectedNode.id, newPortSide, newPortLabel);
              setNewPortLabel('');
            }}
            className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
        {data.ports.length > 0 && (
          <div className="space-y-1">
            {data.ports.map(p => (
              <div key={p.id} className="flex items-center justify-between text-xs px-2 py-1 rounded bg-slate-100 dark:bg-[#0d1117]">
                <span className={p.side === 'in' ? 'text-cyan-500 dark:text-cyan-400' : 'text-amber-500 dark:text-amber-400'}>
                  [{p.side === 'in' ? 'IN' : 'OUT'}] {p.label}
                </span>
                <button
                  type="button"
                  onClick={() => deletePort(selectedNode.id, p.id)}
                  className="text-slate-400 hover:text-red-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
