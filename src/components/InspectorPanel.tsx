import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Crosshair,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Pin,
  Plus,
  Table2,
  Trash2,
  Unlock,
  Upload
} from 'lucide-react';
import {
  DEV_STATUS_META,
  EDGE_TEMPLATES,
  NODE_TYPE_META,
  type DevStatus,
  type ImagePreviewSize,
  type NodeCategory
} from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import { fsAdapter } from '../adapters/fsAdapter';

interface InspectorPanelProps {
  onOpenTableModal: (nodeId: string, blockId: string) => void;
  onFocusNode: (nodeId: string) => void;
  onJumpToCanvasNode: (canvasId: string, nodeId: string) => void;
  onTogglePin: (canvasId: string, nodeId: string) => void;
  isPinned: boolean;
  onNotify: (msg: string) => void;
}

const IMAGE_SIZES: { key: ImagePreviewSize; label: string }[] = [
  { key: 'sm', label: '小' },
  { key: 'md', label: '中' },
  { key: 'lg', label: '大' }
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  onOpenTableModal,
  onFocusNode,
  onJumpToCanvasNode,
  onTogglePin,
  isPinned,
  onNotify
}) => {
  const {
    project,
    projectDir,
    selectedNodeId,
    selectedEdgeId,
    updateNodeMeta,
    deleteNode,
    addBlock,
    updateBlock,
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

  const activeCanvas = project.canvases.find(c => c.id === project.activeCanvasId);
  const selectedNode = activeCanvas?.nodes.find(n => n.id === selectedNodeId) ?? null;
  const selectedEdge = activeCanvas?.edges.find(e => e.id === selectedEdgeId) ?? null;
  const nodeMap = new Map((activeCanvas?.nodes ?? []).map(n => [n.id, n]));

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
    const srcNode = nodeMap.get(selectedEdge.source);
    const dstNode = nodeMap.get(selectedEdge.target);
    return (
      <aside className="flex-1 min-h-0 p-4 flex flex-col gap-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">连线属性</h3>
          <button
            type="button"
            onClick={() => deleteEdge(selectedEdge.id)}
            className="text-xs text-red-500 dark:text-red-400 hover:text-red-300 flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" /> 删除连线
          </button>
        </div>

        <div className="space-y-1.5 text-xs">
          <button
            type="button"
            disabled={!srcNode}
            onClick={() => srcNode && onFocusNode(srcNode.id)}
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] hover:bg-indigo-500/15 flex items-center justify-between gap-2 disabled:opacity-40"
          >
            <span className="truncate flex items-center gap-1.5">
              <ArrowLeft className="w-3 h-3 text-cyan-400 shrink-0" />
              起点：{srcNode ? `${srcNode.data.shortId} ${srcNode.data.title}` : selectedEdge.source}
            </span>
            <Crosshair className="w-3 h-3 shrink-0 text-slate-400" />
          </button>
          <button
            type="button"
            disabled={!dstNode}
            onClick={() => dstNode && onFocusNode(dstNode.id)}
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] hover:bg-indigo-500/15 flex items-center justify-between gap-2 disabled:opacity-40"
          >
            <span className="truncate flex items-center gap-1.5">
              <ArrowRight className="w-3 h-3 text-amber-400 shrink-0" />
              终点：{dstNode ? `${dstNode.data.shortId} ${dstNode.data.title}` : selectedEdge.target}
            </span>
            <Crosshair className="w-3 h-3 shrink-0 text-slate-400" />
          </button>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">自定义连线标签</label>
          <input
            type="text"
            value={String(selectedEdge.label ?? '')}
            onChange={e => updateEdge(selectedEdge.id, { label: e.target.value })}
            placeholder="输入跳转或数据说明..."
            className="w-full px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-2">一键套用连线模板（不限类型）</label>
          <div className="grid grid-cols-2 gap-2">
            {EDGE_TEMPLATES.map(tpl => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => updateEdge(selectedEdge.id, { templateId: tpl.id })}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-indigo-500 text-xs text-left flex items-center gap-2"
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: tpl.color }} />
                <span className="truncate">{tpl.label}</span>
              </button>
            ))}
          </div>
        </div>
      </aside>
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

  if (data.portalTarget) {
    const srcCanvas = project.canvases.find(c => c.id === data.portalTarget?.canvasId);
    const srcNode = srcCanvas?.nodes.find(n => n.id === data.portalTarget?.nodeId);
    return (
      <aside className="flex-1 min-h-0 p-4 flex flex-col gap-4 overflow-y-auto text-xs">
        <div className="flex items-center justify-between">
          <span className="font-mono font-bold text-indigo-400 flex items-center gap-1">
            <ExternalLink className="w-3.5 h-3.5" /> 跨画布代理节点
          </span>
          <button
            type="button"
            onClick={() => deleteNode(selectedNode.id)}
            className="text-red-500 dark:text-red-400 hover:underline flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" /> 删除代理
          </button>
        </div>
        <div className="rounded-xl p-3 bg-indigo-500/10 border border-indigo-500/30 space-y-2">
          <div className="text-slate-400 text-[11px]">源节点（内容实时同步）</div>
          <div className="font-semibold text-sm">{srcNode ? `${srcNode.data.shortId} · ${srcNode.data.title}` : '源节点已不存在'}</div>
          <div className="text-[11px] text-slate-400">所在画布：{srcCanvas?.name ?? data.portalTarget.canvasId}</div>
          {srcNode && (
            <button
              type="button"
              onClick={() => onJumpToCanvasNode(data.portalTarget!.canvasId, data.portalTarget!.nodeId)}
              className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center justify-center gap-1.5"
            >
              <Crosshair className="w-3.5 h-3.5" /> 跨画布跳转编辑源节点
            </button>
          )}
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          代理节点会实时镜像源节点的标题、状态与全部内容块，也可在当前画布中参与连线。
        </p>
      </aside>
    );
  }

  const incomingEdges = (activeCanvas?.edges ?? []).filter(e => e.target === selectedNode.id);
  const outgoingEdges = (activeCanvas?.edges ?? []).filter(e => e.source === selectedNode.id);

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
            onClick={() => deleteNode(selectedNode.id)}
            className="text-xs text-red-500 dark:text-red-400 hover:text-red-300 flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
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

      {/* Title & Metadata */}
      <div className="space-y-2.5">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">节点标题</label>
          <input
            type="text"
            value={data.title}
            onChange={e => updateNodeMeta(selectedNode.id, { title: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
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

      {/* Edit Blocks */}
      <div className="space-y-3">
        {data.blocks.map(block => (
          <div key={block.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1117] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                {block.kind === 'markdown' && <FileText className="w-3 h-3" />}
                {block.kind === 'table' && <Table2 className="w-3 h-3 text-cyan-400" />}
                {block.kind === 'image' && <ImageIcon className="w-3 h-3 text-pink-400" />}
                {block.kind === 'markdown' ? 'Markdown 块' : block.kind === 'table' ? '表格块' : '图片块'}
              </span>
              <button
                type="button"
                onClick={() => deleteBlock(selectedNode.id, block.id)}
                className="text-slate-400 hover:text-red-400"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {block.kind === 'markdown' && (
              <>
                <input
                  type="text"
                  value={block.title ?? ''}
                  onChange={e => updateBlock(selectedNode.id, block.id, { title: e.target.value })}
                  placeholder="小节标题（选填）"
                  className="w-full px-2 py-1 rounded text-xs bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700"
                />
                <textarea
                  rows={5}
                  value={block.content}
                  onChange={e => updateBlock(selectedNode.id, block.id, { content: e.target.value })}
                  placeholder="支持标准 Markdown 语法..."
                  className="w-full px-2 py-1.5 rounded text-xs font-mono bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
                />
              </>
            )}

            {block.kind === 'table' && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={block.title}
                  onChange={e => updateBlock(selectedNode.id, block.id, { title: e.target.value })}
                  className="w-full px-2 py-1 rounded text-xs bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => onOpenTableModal(selectedNode.id, block.id)}
                  className="w-full py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-500 dark:text-indigo-300 text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  打开宽屏表格编辑器（{block.rows.length} 行）
                </button>
              </div>
            )}

            {block.kind === 'image' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <button
                    type="button"
                    onClick={() => updateBlock(selectedNode.id, block.id, { collapsed: !block.collapsed })}
                    className="text-indigo-500 dark:text-indigo-400 hover:underline"
                  >
                    {block.collapsed ? '展开画布预览' : '折叠画布预览'}
                  </button>
                  <div className="flex items-center gap-1">
                    {IMAGE_SIZES.map(sz => (
                      <button
                        key={sz.key}
                        type="button"
                        onClick={() => updateBlock(selectedNode.id, block.id, { previewSize: sz.key })}
                        className={`px-1.5 py-0.5 rounded ${
                          (block.previewSize ?? 'md') === sz.key
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>
                {block.src && (
                  <img src={block.src} alt={block.filename} className="w-full max-h-32 object-contain rounded bg-black/20" />
                )}
                {block.assetPath && (
                  <div className="text-[10px] font-mono text-slate-400 truncate" title={block.assetPath}>
                    归档：{block.assetPath}
                  </div>
                )}
                <label className="block text-[10px] text-slate-400">图片描述框（留空则占位原名，不随 MD 导出）</label>
                <input
                  type="text"
                  value={block.description}
                  onChange={e => updateBlock(selectedNode.id, block.id, { description: e.target.value })}
                  placeholder={block.filename}
                  className="w-full px-2 py-1 rounded text-xs bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700"
                />
              </div>
            )}
          </div>
        ))}
      </div>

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
                const dstId = portalTargetCanvas && otherCanvases.some(c => c.id === portalTargetCanvas)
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
