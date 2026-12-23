import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronsUpDown,
  CopyPlus,
  Crosshair,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Maximize2,
  Plus,
  Table2,
  Trash2
} from 'lucide-react';
import {
  EDGE_TEMPLATES,
  type ContentBlock,
  type GameEdge,
  type GameNode,
  type ImagePreviewSize,
  type ProjectData,
  type TableBlock
} from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import { RichMarkdownEditor } from './RichMarkdownEditor';

const IMAGE_SIZES: { key: ImagePreviewSize; label: string }[] = [
  { key: 'sm', label: '小' },
  { key: 'md', label: '中' },
  { key: 'lg', label: '大' }
];

interface EdgeInspectorProps {
  edge: GameEdge;
  nodeMap: Map<string, GameNode>;
  onFocusNode: (nodeId: string) => void;
  onUpdateEdge: (edgeId: string, patch: { label?: string; templateId?: string }) => void;
  onDeleteEdge: (edgeId: string) => void;
}

export const EdgeInspector: React.FC<EdgeInspectorProps> = ({
  edge,
  nodeMap,
  onFocusNode,
  onUpdateEdge,
  onDeleteEdge
}) => {
  const srcNode = nodeMap.get(edge.source);
  const dstNode = nodeMap.get(edge.target);

  return (
    <aside className="flex-1 min-h-0 p-4 flex flex-col gap-4 overflow-y-auto">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold">连线属性</h3>
        <button
          type="button"
          onClick={() => onDeleteEdge(edge.id)}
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
            起点：{srcNode ? `${srcNode.data.shortId} ${srcNode.data.title}` : edge.source}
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
            终点：{dstNode ? `${dstNode.data.shortId} ${dstNode.data.title}` : edge.target}
          </span>
          <Crosshair className="w-3 h-3 shrink-0 text-slate-400" />
        </button>
      </div>

      <div>
        <label className="block text-xs text-slate-400 mb-1">自定义连线标签</label>
        <input
          type="text"
          value={String(edge.label ?? '')}
          onChange={e => onUpdateEdge(edge.id, { label: e.target.value })}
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
              onClick={() => onUpdateEdge(edge.id, { templateId: tpl.id })}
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
};

interface PortalNodeInspectorProps {
  node: GameNode;
  project: ProjectData;
  onJumpToCanvasNode: (canvasId: string, nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
}

export const PortalNodeInspector: React.FC<PortalNodeInspectorProps> = ({
  node,
  project,
  onJumpToCanvasNode,
  onDeleteNode
}) => {
  const portalTarget = node.data.portalTarget;
  const srcCanvas = project.canvases.find(c => c.id === portalTarget?.canvasId);
  const srcNode = srcCanvas?.nodes.find(n => n.id === portalTarget?.nodeId);

  return (
    <aside className="flex-1 min-h-0 p-4 flex flex-col gap-4 overflow-y-auto text-xs">
      <div className="flex items-center justify-between">
        <span className="font-mono font-bold text-indigo-400 flex items-center gap-1">
          <ExternalLink className="w-3.5 h-3.5" /> 跨画布代理节点
        </span>
        <button
          type="button"
          onClick={() => onDeleteNode(node.id)}
          className="text-red-500 dark:text-red-400 hover:underline flex items-center gap-1"
        >
          <Trash2 className="w-3.5 h-3.5" /> 删除代理
        </button>
      </div>
      <div className="rounded-xl p-3 bg-indigo-500/10 border border-indigo-500/30 space-y-2">
        <div className="text-slate-400 text-[11px]">源节点（内容实时同步）</div>
        <div className="font-semibold text-sm">
          {srcNode ? `${srcNode.data.shortId} · ${srcNode.data.title}` : '源节点已不存在'}
        </div>
        <div className="text-[11px] text-slate-400">
          所在画布：{srcCanvas?.name ?? portalTarget?.canvasId}
        </div>
        {srcNode && portalTarget && (
          <button
            type="button"
            onClick={() => onJumpToCanvasNode(portalTarget.canvasId, portalTarget.nodeId)}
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
};

interface InlineQuickTableProps {
  nodeId: string;
  block: TableBlock;
  isWideDrawer: boolean;
  onUpdateBlock: (nodeId: string, blockId: string, patch: Partial<ContentBlock>) => void;
  onOpenTableModal: (nodeId: string, blockId: string) => void;
}

const InlineQuickTable: React.FC<InlineQuickTableProps> = ({
  nodeId,
  block,
  isWideDrawer,
  onUpdateBlock,
  onOpenTableModal
}) => {
  const [showAllRows, setShowAllRows] = useState(false);
  const editedSessionRef = useRef(false);
  const defaultLimit = isWideDrawer ? 10 : 6;
  const visibleRows = showAllRows ? block.rows : block.rows.slice(0, defaultLimit);
  const hiddenCount = Math.max(0, block.rows.length - visibleRows.length);

  const ensureHistoryOnce = () => {
    if (!editedSessionRef.current) {
      useProjectStore.getState().pushHistory();
      editedSessionRef.current = true;
    }
  };

  const handleCellChange = (rowIdx: number, colIdx: number, val: string) => {
    ensureHistoryOnce();
    const nextRows = block.rows.map((r, ri) => {
      if (ri !== rowIdx) return r;
      const copy = [...r];
      while (copy.length < block.columns.length) copy.push('');
      copy[colIdx] = val;
      return copy;
    });
    onUpdateBlock(nodeId, block.id, { rows: nextRows });
  };

  const handleAddRow = () => {
    useProjectStore.getState().pushHistory();
    const emptyRow = block.columns.map(() => '');
    onUpdateBlock(nodeId, block.id, { rows: [...block.rows, emptyRow] });
    setShowAllRows(true);
  };

  const handleDeleteRow = (rowIdx: number) => {
    useProjectStore.getState().pushHistory();
    const nextRows = block.rows.filter((_, idx) => idx !== rowIdx);
    onUpdateBlock(nodeId, block.id, { rows: nextRows });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={block.title}
          onChange={e => onUpdateBlock(nodeId, block.id, { title: e.target.value })}
          className="flex-1 min-w-0 px-2 py-1 rounded text-xs bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
        />
        <button
          type="button"
          onClick={() => onOpenTableModal(nodeId, block.id)}
          className="px-2 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-500 dark:text-indigo-300 text-[11px] font-medium flex items-center gap-1 shrink-0"
          title="打开宽屏电子表格编辑器（支持 TSV 粘贴、列管理、排序筛选与 CSV/JSON 导出）"
        >
          <Maximize2 className="w-3 h-3" />
          <span>宽屏表</span>
        </button>
      </div>

      {block.fileBinding && (
        <button
          type="button"
          onClick={() => onOpenTableModal(nodeId, block.id)}
          className="w-full px-2 py-1 rounded-md bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 text-[10px] text-cyan-700 dark:text-cyan-300 flex items-center justify-between gap-1.5 text-left transition-colors"
          title="点击打开宽屏表进行引擎 JSON/CSV 双向差异同步"
        >
          <span className="font-mono truncate">引擎绑定：{block.fileBinding.filePath}</span>
          <span className="shrink-0 opacity-80">点此同步 →</span>
        </button>
      )}

      {block.columns.length > 0 && (
        <div
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] overflow-x-auto max-h-[340px] overflow-y-auto"
          onBlur={() => {
            editedSessionRef.current = false;
          }}
        >
          <table className="w-full text-[11px] border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-[#1c222d]">
              <tr>
                {block.columns.map((col, cIdx) => (
                  <th
                    key={`${col}_${cIdx}`}
                    className="px-2 py-1 text-left font-semibold text-slate-600 dark:text-slate-300 border-b border-r border-slate-200 dark:border-slate-800 whitespace-nowrap min-w-[78px]"
                  >
                    {col}
                  </th>
                ))}
                <th className="w-6 border-b border-slate-200 dark:border-slate-800" />
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={block.columns.length + 1} className="px-2 py-3 text-center text-slate-400">
                    暂无数据行，点击下方「添加一行」开始录入
                  </td>
                </tr>
              ) : (
                visibleRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="group border-b border-slate-100 dark:border-slate-800/70 last:border-b-0 hover:bg-indigo-500/[0.04]"
                  >
                    {block.columns.map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className="p-0 border-r border-slate-200/70 dark:border-slate-800/70"
                      >
                        <input
                          type="text"
                          value={row[cIdx] ?? ''}
                          onChange={e => handleCellChange(rIdx, cIdx, e.target.value)}
                          className={`w-full px-2 py-1 bg-transparent focus:bg-indigo-500/10 focus:outline-none text-[11px] ${
                            cIdx === 0 ? 'font-mono font-medium text-indigo-600 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-200'
                          }`}
                        />
                      </td>
                    ))}
                    <td className="px-1 text-center">
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(rIdx)}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-400 p-0.5 transition-opacity"
                        title="删除此行"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
        <button
          type="button"
          onClick={handleAddRow}
          className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:border-indigo-500/60 hover:text-indigo-400 flex items-center gap-1 transition-colors"
        >
          <Plus className="w-3 h-3" /> 添加一行
        </button>
        <div className="flex items-center gap-2">
          <span>
            {block.rows.length} 行 × {block.columns.length} 列
          </span>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllRows(true)}
              className="text-indigo-500 dark:text-indigo-400 hover:underline"
            >
              展开其余 {hiddenCount} 行
            </button>
          )}
          {showAllRows && block.rows.length > defaultLimit && (
            <button
              type="button"
              onClick={() => setShowAllRows(false)}
              className="text-slate-400 hover:text-slate-200 hover:underline"
            >
              收起
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface InspectorBlockListProps {
  nodeId: string;
  blocks: ContentBlock[];
  project: ProjectData;
  focusedBlockId?: string | null;
  isWideDrawer?: boolean;
  onJumpToShortId?: (shortId: string) => void;
  onUpdateBlock: (nodeId: string, blockId: string, patch: Partial<ContentBlock>) => void;
  onMoveBlock: (nodeId: string, blockId: string, dir: 'up' | 'down') => void;
  onDuplicateBlock: (nodeId: string, blockId: string) => void;
  onDeleteBlock: (nodeId: string, blockId: string) => void;
  onOpenTableModal: (nodeId: string, blockId: string) => void;
  onOpenMarkdownModal: (nodeId: string, blockId: string) => void;
}

export const InspectorBlockList: React.FC<InspectorBlockListProps> = ({
  nodeId,
  blocks,
  project,
  focusedBlockId,
  isWideDrawer = false,
  onJumpToShortId,
  onUpdateBlock,
  onMoveBlock,
  onDuplicateBlock,
  onDeleteBlock,
  onOpenTableModal,
  onOpenMarkdownModal
}) => {
  const blockRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [blockHeights, setBlockHeights] = useState<Record<string, number>>({});
  const [tallBlockId, setTallBlockId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusedBlockId) return;
    const el = blockRefs.current[focusedBlockId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [focusedBlockId]);

  const toggleTallBlock = (blockId: string) => {
    setTallBlockId(prev => {
      const next = prev === blockId ? null : blockId;
      if (next) {
        window.requestAnimationFrame(() => {
          blockRefs.current[blockId]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
      return next;
    });
  };

  return (
  <div className="space-y-3">
    {blocks.map((block, idx) => (
      <div
        key={block.id}
        ref={el => {
          blockRefs.current[block.id] = el;
        }}
        className={`rounded-lg border p-2.5 space-y-2 transition-colors ${
          focusedBlockId === block.id
            ? 'border-indigo-500 ring-1 ring-indigo-500/40 bg-indigo-500/[0.04] dark:bg-indigo-500/[0.08]'
            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1117]'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
            {block.kind === 'markdown' && <FileText className="w-3 h-3" />}
            {block.kind === 'table' && <Table2 className="w-3 h-3 text-cyan-400" />}
            {block.kind === 'image' && <ImageIcon className="w-3 h-3 text-pink-400" />}
            {block.kind === 'markdown' ? 'Markdown 块' : block.kind === 'table' ? '表格块' : '图片块'}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => onMoveBlock(nodeId, block.id, 'up')}
              className="p-0.5 text-slate-400 hover:text-indigo-400 disabled:opacity-25"
              title="上移块"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={idx === blocks.length - 1}
              onClick={() => onMoveBlock(nodeId, block.id, 'down')}
              className="p-0.5 text-slate-400 hover:text-indigo-400 disabled:opacity-25"
              title="下移块"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onDuplicateBlock(nodeId, block.id)}
              className="p-0.5 text-slate-400 hover:text-cyan-400"
              title="复制块"
            >
              <CopyPlus className="w-3 h-3" />
            </button>
            {block.kind === 'markdown' && (
              <>
                <button
                  type="button"
                  onClick={() => toggleTallBlock(block.id)}
                  className={`p-0.5 rounded transition-colors ${
                    tallBlockId === block.id
                      ? 'text-indigo-500 dark:text-indigo-400 bg-indigo-500/15'
                      : 'text-slate-400 hover:text-indigo-400'
                  }`}
                  title={tallBlockId === block.id ? '还原自适应高度' : '在侧栏内拉长占满写作高度（也可拖动底部手柄）'}
                >
                  <ChevronsUpDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMarkdownModal(nodeId, block.id)}
                  className="p-0.5 text-slate-400 hover:text-indigo-400"
                  title="在独立大窗中写作"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onDeleteBlock(nodeId, block.id)}
              className="p-0.5 text-slate-400 hover:text-red-400"
              title="删除块（可 Ctrl+Z 撤销）"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {block.kind === 'markdown' && (
          <>
            <input
              type="text"
              value={block.title ?? ''}
              onChange={e => onUpdateBlock(nodeId, block.id, { title: e.target.value })}
              placeholder="小节标题（选填）"
              className="w-full px-2 py-1 rounded text-xs bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
            />
            <RichMarkdownEditor
              key={`${nodeId}_${block.id}`}
              value={block.content}
              onChange={nextMd => onUpdateBlock(nodeId, block.id, { content: nextMd })}
              project={project}
              onJumpToShortId={onJumpToShortId}
              compact={!isWideDrawer}
              autoFocus={focusedBlockId === block.id}
              minHeightClass={isWideDrawer ? 'min-h-[210px]' : 'min-h-[170px]'}
              resizableHeight
              heightPx={
                tallBlockId === block.id
                  ? Math.max(460, (typeof window !== 'undefined' ? window.innerHeight : 900) - 230)
                  : blockHeights[block.id] ?? null
              }
              onHeightChange={nextH => {
                if (tallBlockId === block.id) setTallBlockId(null);
                setBlockHeights(prev => {
                  const copy = { ...prev };
                  if (nextH === null) delete copy[block.id];
                  else copy[block.id] = nextH;
                  return copy;
                });
              }}
            />
          </>
        )}

        {block.kind === 'table' && (
          <InlineQuickTable
            nodeId={nodeId}
            block={block}
            isWideDrawer={isWideDrawer}
            onUpdateBlock={onUpdateBlock}
            onOpenTableModal={onOpenTableModal}
          />
        )}

        {block.kind === 'image' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <button
                type="button"
                onClick={() => onUpdateBlock(nodeId, block.id, { collapsed: !block.collapsed })}
                className="text-indigo-500 dark:text-indigo-400 hover:underline"
              >
                {block.collapsed ? '展开画布预览' : '折叠画布预览'}
              </button>
              <div className="flex items-center gap-1">
                {IMAGE_SIZES.map(sz => (
                  <button
                    key={sz.key}
                    type="button"
                    onClick={() => onUpdateBlock(nodeId, block.id, { previewSize: sz.key })}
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
              onChange={e => onUpdateBlock(nodeId, block.id, { description: e.target.value })}
              placeholder={block.filename}
              className="w-full px-2 py-1 rounded text-xs bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700"
            />
          </div>
        )}
      </div>
    ))}
  </div>
  );
};
