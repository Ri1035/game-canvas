import React, { useEffect, useRef, useState } from 'react';
import {
  Handle,
  NodeResizer,
  Position,
  useStore,
  useUpdateNodeInternals,
  type NodeProps,
  type ResizeParams
} from '@xyflow/react';
import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Table2,
  Trash2
} from 'lucide-react';
import { DEV_STATUS_META, NODE_TYPE_META, type GameEdge, type GameNode, type ImagePreviewSize } from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import { matchesPerspective } from '../utils/graphAnalysis';
import { MarkdownPreview } from './MarkdownPreview';

const EMPTY_SET = new Set<string>();
const EMPTY_EDGES: GameEdge[] = [];

export interface CanvasNodeContextValue {
  openTableModal: (nodeId: string, blockId: string) => void;
  openMarkdownModal: (nodeId: string, blockId: string) => void;
  focusNode: (nodeId: string) => void;
  jumpToCanvasNode: (canvasId: string, nodeId: string) => void;
  jumpToShortId: (shortId: string) => void;
  requestDeleteNode: (nodeId: string) => void;
  perspective: 'all' | 'flow' | 'ui' | 'data';
  traceNodeId: string | null;
  traceUpstream: Set<string>;
  traceDownstream: Set<string>;
  walkthroughNodeId: string | null;
}

export const CanvasNodeContext = React.createContext<CanvasNodeContextValue>({
  openTableModal: () => {},
  openMarkdownModal: () => {},
  focusNode: () => {},
  jumpToCanvasNode: () => {},
  jumpToShortId: () => {},
  requestDeleteNode: () => {},
  perspective: 'all',
  traceNodeId: null,
  traceUpstream: EMPTY_SET,
  traceDownstream: EMPTY_SET,
  walkthroughNodeId: null
});

const IMAGE_SIZE_CLASSES: Record<ImagePreviewSize, string> = {
  sm: 'max-h-24',
  md: 'max-h-40',
  lg: 'max-h-72'
};

const IMAGE_SIZE_LABELS: { key: ImagePreviewSize; label: string }[] = [
  { key: 'sm', label: '小' },
  { key: 'md', label: '中' },
  { key: 'lg', label: '大' }
];

export const CanvasNode: React.FC<NodeProps<GameNode>> = ({ id, data, selected }) => {
  const zoom = useStore(s => s.transform[2]);
  const isZoomedOut = zoom < 0.32;
  const updateNodeInternals = useUpdateNodeInternals();

  const updateBlock = useProjectStore(s => s.updateBlock);
  const pushHistory = useProjectStore(s => s.pushHistory);
  const resizeNode = useProjectStore(s => s.resizeNode);
  const selectedNodeId = useProjectStore(s => s.selectedNodeId);
  const project = useProjectStore(s => s.project);
  const currentNode = useProjectStore(s => {
    const active = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    return active?.nodes.find(n => n.id === id);
  });
  const edges = useProjectStore(s => {
    const active = s.project.canvases.find(c => c.id === s.project.activeCanvasId);
    return active?.edges ?? EMPTY_EDGES;
  });

  const isSelected = Boolean(selected || selectedNodeId === id);
  const customWidth =
    typeof currentNode?.style?.width === 'number' ? currentNode.style.width : undefined;
  const customHeight =
    typeof currentNode?.style?.height === 'number' ? currentNode.style.height : undefined;
  const [liveSize, setLiveSize] = useState<{ width: number; height?: number } | null>(null);
  const resizeStartHeightRef = useRef<number | null>(null);
  const effectiveWidth = liveSize?.width ?? customWidth ?? 320;
  const effectiveHeight = liveSize?.height ?? customHeight;
  const isExpandedCard = effectiveWidth >= 380 || effectiveHeight !== undefined;
  const {
    openTableModal,
    openMarkdownModal,
    focusNode,
    jumpToCanvasNode,
    jumpToShortId,
    requestDeleteNode,
    perspective,
    traceNodeId,
    traceUpstream,
    traceDownstream,
    walkthroughNodeId
  } = React.useContext(CanvasNodeContext);

  const portalTarget = data.portalTarget;
  const portalSrcCanvas = portalTarget
    ? project.canvases.find(c => c.id === portalTarget.canvasId)
    : undefined;
  const portalSrcNode = portalTarget
    ? portalSrcCanvas?.nodes.find(n => n.id === portalTarget.nodeId)
    : undefined;

  const effective = portalSrcNode ? portalSrcNode.data : data;
  const typeMeta = NODE_TYPE_META[effective.category] ?? NODE_TYPE_META.note;
  const statusMeta = DEV_STATUS_META[effective.status] ?? DEV_STATUS_META.draft;

  const matchesView = matchesPerspective(effective.category, perspective);

  const isTraceRoot = traceNodeId === id;
  const isUpstream = traceUpstream.has(id);
  const isDownstream = traceDownstream.has(id);
  const isWalkthroughCurrent = walkthroughNodeId === id;
  const traceDimmed = traceNodeId !== null && !isTraceRoot && !isUpstream && !isDownstream;
  const isDimmed = !matchesView || traceDimmed;

  const inPorts = data.ports.filter(p => p.side === 'in');
  const outPorts = data.ports.filter(p => p.side === 'out');

  useEffect(() => {
    updateNodeInternals(id);
  }, [id, isZoomedOut, data.ports.length, customWidth, customHeight, updateNodeInternals]);

  const handleResizeStart = (_event: unknown, params: ResizeParams) => {
    pushHistory();
    resizeStartHeightRef.current = params.height;
    setLiveSize({ width: params.width, height: customHeight });
  };

  const handleResize = (_event: unknown, params: ResizeParams) => {
    const startH = resizeStartHeightRef.current;
    const heightChanged = startH !== null && Math.abs(params.height - startH) > 3;
    setLiveSize({
      width: params.width,
      height: heightChanged || customHeight !== undefined ? params.height : undefined
    });
  };

  const handleResizeEnd = (_event: unknown, params: ResizeParams) => {
    const startH = resizeStartHeightRef.current;
    const heightChanged = startH !== null && Math.abs(params.height - startH) > 3;
    const nextSize: { width?: number; height?: number; x?: number; y?: number } = {
      width: params.width,
      x: params.x,
      y: params.y
    };
    if (heightChanged || customHeight !== undefined) {
      nextSize.height = params.height;
    }
    setLiveSize(null);
    resizeNode(id, nextSize, false);
    resizeStartHeightRef.current = null;
    window.requestAnimationFrame(() => updateNodeInternals(id));
  };

  const renderCellContent = (val: string) => {
    const tokenRegex = /(^|[\s,;/()（）])(@[A-Za-z0-9_-]+(?::[A-Za-z0-9_-]+)?)/g;
    if (!tokenRegex.test(val)) return val;
    tokenRegex.lastIndex = 0;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(val)) !== null) {
      const lead = match[1];
      const refToken = match[2];
      const refId = refToken.slice(1);
      if (match.index > lastIndex) parts.push(val.slice(lastIndex, match.index));
      if (lead) parts.push(lead);
      parts.push(
        <button
          key={`${match.index}_${refToken}`}
          type="button"
          onClick={e => {
            e.stopPropagation();
            jumpToShortId(refId);
          }}
          className="text-cyan-600 dark:text-cyan-400 hover:underline font-mono"
          title={`点击跳转到 ${refId}`}
        >
          {refToken}
        </button>
      );
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < val.length) parts.push(val.slice(lastIndex));
    return parts;
  };

  return (
    <div
      onDoubleClick={
        portalTarget
          ? e => {
              e.stopPropagation();
              jumpToCanvasNode(portalTarget.canvasId, portalTarget.nodeId);
            }
          : undefined
      }
      className={`rounded-xl border transition-shadow shadow-lg select-none flex flex-col box-border ${
        portalTarget ? 'border-dashed' : ''
      } ${isDimmed ? 'opacity-25' : 'opacity-100'} ${
        isWalkthroughCurrent
          ? 'ring-4 ring-emerald-500 border-emerald-400'
          : isTraceRoot
          ? 'ring-2 ring-indigo-500 border-indigo-400'
          : isUpstream
          ? 'ring-2 ring-cyan-400 border-cyan-400'
          : isDownstream
          ? 'ring-2 ring-amber-400 border-amber-400'
          : isSelected
          ? 'ring-2 ring-indigo-500 border-indigo-400'
          : portalTarget
          ? 'border-indigo-400/70'
          : 'border-slate-300 dark:border-slate-700/80'
      } bg-white dark:bg-[#161b22] text-slate-900 dark:text-slate-100`}
      style={
        isZoomedOut
          ? { width: customWidth ? Math.min(customWidth, 340) : 260 }
          : {
              width: liveSize ? liveSize.width : customWidth !== undefined ? '100%' : 320,
              height: liveSize?.height ?? (customHeight !== undefined ? '100%' : undefined)
            }
      }
    >
      <NodeResizer
        nodeId={id}
        isVisible={Boolean(isSelected && !isZoomedOut)}
        minWidth={240}
        maxWidth={960}
        minHeight={140}
        maxHeight={1200}
        onResizeStart={handleResizeStart}
        onResize={handleResize}
        onResizeEnd={handleResizeEnd}
      />
      {/* Default generic Left/Right handles */}
      <Handle
        type="target"
        position={Position.Left}
        id="default-in"
        className="!w-3 !h-3 !bg-slate-400 !border-2 !border-[#0d1117]"
        style={{ top: 24 }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="default-out"
        className="!w-3 !h-3 !bg-indigo-400 !border-2 !border-[#0d1117]"
        style={{ top: 24 }}
      />
      {/* Keep custom port handles mounted while zoomed out so connected edges remain visible */}
      {isZoomedOut &&
        inPorts.map((p, idx) => (
          <Handle
            key={`lod-in-${p.id}`}
            type="target"
            position={Position.Left}
            id={p.id}
            className="!w-2 !h-2 !bg-cyan-400 !border !border-[#0d1117]"
            style={{ top: 44 + idx * 12 }}
          />
        ))}
      {isZoomedOut &&
        outPorts.map((p, idx) => (
          <Handle
            key={`lod-out-${p.id}`}
            type="source"
            position={Position.Right}
            id={p.id}
            className="!w-2 !h-2 !bg-amber-400 !border !border-[#0d1117]"
            style={{ top: 44 + idx * 12 }}
          />
        ))}

      {/* Top semantic color strip */}
      <div
        className="h-1.5 rounded-t-xl w-full"
        style={{ backgroundColor: typeMeta.color }}
      />

      {/* Header */}
      <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">
        {portalTarget && (
          <div className="mb-1.5 flex items-center justify-between gap-1 text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-500 dark:text-indigo-300">
            <span className="truncate flex items-center gap-1">
              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
              传送门 → {portalSrcCanvas?.name ?? '未知画布'}
            </span>
            <span className="shrink-0 opacity-80">双击跳转</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-1 min-w-0">
            <span
              className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded whitespace-nowrap"
              style={{ backgroundColor: typeMeta.badgeBg, color: typeMeta.color }}
            >
              {portalTarget ? `PTR:${effective.shortId}` : data.shortId}
            </span>
            {effective.locked && (
              <span
                className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-500 dark:text-rose-300 flex items-center gap-0.5 whitespace-nowrap shrink-0"
                title="红线规格：不可私自降级，受补丁引擎保护"
              >
                <Lock className="w-2.5 h-2.5" /> 红线
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span
              className="text-[11px] font-medium px-1.5 py-0.5 rounded whitespace-nowrap shrink-0"
              style={{ backgroundColor: statusMeta.bg, color: statusMeta.color }}
            >
              {statusMeta.label}
            </span>
            {isSelected && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  requestDeleteNode(id);
                }}
                className="p-0.5 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-colors"
                title="删除节点 (Delete)"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        <div
          className={`font-bold leading-snug ${
            isZoomedOut ? 'text-base py-1' : 'text-sm'
          }`}
        >
          {effective.title}
        </div>
        {isZoomedOut && (
          <div className="text-xs text-slate-400 mt-1">
            {typeMeta.label} · {effective.blocks.length} 个内容块
          </div>
        )}
      </div>

      {/* Detailed blocks (hidden when zoomed out for clean LOD) */}
      {!isZoomedOut && (
        <>
        <div
          className={`p-2.5 space-y-2.5 overflow-y-auto overflow-x-hidden nodrag nowheel ${
            effectiveHeight !== undefined ? 'flex-1 min-h-0' : 'max-h-[540px]'
          }`}
        >
          {portalTarget && !portalSrcNode && (
            <div className="text-xs text-red-400 italic py-2 text-center">
              源节点已删除或移动，可在右侧删除此代理节点
            </div>
          )}
          {!portalTarget && effective.blocks.length === 0 && (
            <div className="text-xs text-slate-400 italic py-2 text-center">
              空节点 · 在右侧属性面板添加文本、表格或图片
            </div>
          )}

          {effective.blocks.map(block => {
            if (block.kind === 'markdown') {
              const totalLines = block.content ? block.content.split('\n').length : 0;
              return (
                <div
                  key={block.id}
                  onDoubleClick={e => {
                    e.stopPropagation();
                    if (portalTarget) {
                      jumpToCanvasNode(portalTarget.canvasId, portalTarget.nodeId);
                    } else {
                      openMarkdownModal(id, block.id);
                    }
                  }}
                  title={portalTarget ? '代理节点：双击跳转到源节点编辑' : '双击在右侧所见即所得写作抽屉编辑'}
                  className="rounded-lg bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 p-2 cursor-pointer hover:border-indigo-500/70 transition-colors"
                >
                  <div className="flex items-center justify-between gap-1.5 text-[11px] text-slate-400 mb-1 font-medium">
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      <FileText className="w-3 h-3 shrink-0" />
                      <span className="truncate">{block.title || 'Markdown 文本'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        if (portalTarget) {
                          jumpToCanvasNode(portalTarget.canvasId, portalTarget.nodeId);
                        } else {
                          openMarkdownModal(id, block.id);
                        }
                      }}
                      className="text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center gap-0.5 shrink-0"
                    >
                      <Maximize2 className="w-2.5 h-2.5" />
                      {portalTarget ? '跳源节点' : '写作'}
                    </button>
                  </div>
                  <div className={isExpandedCard ? '' : 'max-h-[196px] overflow-hidden'}>
                    {block.content ? (
                      <MarkdownPreview content={block.content} compact onJumpToShortId={jumpToShortId} />
                    ) : (
                      <span className="text-xs text-slate-400">（双击在右侧抽屉写作）</span>
                    )}
                  </div>
                  {!isExpandedCard && totalLines > 8 && (
                    <div className="text-[10px] text-center pt-1 mt-1 border-t border-slate-200/70 dark:border-slate-800/70 text-slate-400">
                      共 {totalLines} 行 · 拖大节点看全文或双击写作
                    </div>
                  )}
                </div>
              );
            }

            if (block.kind === 'table') {
              const previewRows = block.rows.slice(0, 4);
              return (
                <div
                  key={block.id}
                  onDoubleClick={() => {
                    if (portalTarget) {
                      jumpToCanvasNode(portalTarget.canvasId, portalTarget.nodeId);
                    } else {
                      openTableModal(id, block.id);
                    }
                  }}
                  className="rounded-lg bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 overflow-hidden cursor-pointer hover:border-indigo-500/70 transition-colors"
                  title={portalTarget ? '代理节点：双击跳转到源节点编辑表格' : '双击进入宽屏表格编辑'}
                >
                  <div className="flex items-center justify-between px-2 py-1.5 bg-slate-100 dark:bg-[#1c222d] border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <Table2 className="w-3 h-3 text-cyan-400" />
                      <span>{block.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (portalTarget) {
                          jumpToCanvasNode(portalTarget.canvasId, portalTarget.nodeId);
                        } else {
                          openTableModal(id, block.id);
                        }
                      }}
                      className="text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center gap-0.5"
                    >
                      <Maximize2 className="w-2.5 h-2.5" />
                      {portalTarget ? '跳源节点' : '宽屏编辑'}
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          {block.columns.slice(0, 4).map((col, ci) => (
                            <th key={ci} className="text-left px-2 py-1 font-medium truncate max-w-[80px]">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {previewRows.map((row, ri) => (
                          <tr key={ri} className="border-b last:border-b-0 border-slate-200/70 dark:border-slate-800/70">
                            {block.columns.slice(0, 4).map((_, ci) => (
                              <td key={ci} className="px-2 py-1 text-slate-700 dark:text-slate-300 truncate max-w-[80px]">
                                {renderCellContent(row[ci] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {block.rows.length > 4 && (
                    <div className="text-[10px] text-center py-1 text-slate-400 bg-slate-100/70 dark:bg-[#1c222d]/60">
                      共 {block.rows.length} 行 · 双击查看全部
                    </div>
                  )}
                </div>
              );
            }

            const sizeKey: ImagePreviewSize = block.previewSize ?? 'md';
            return (
              <div
                key={block.id}
                className="rounded-lg bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                  <button
                    type="button"
                    disabled={Boolean(portalTarget)}
                    onClick={() => !portalTarget && updateBlock(id, block.id, { collapsed: !block.collapsed })}
                    className="flex items-center gap-1 hover:text-slate-200 min-w-0 disabled:cursor-default"
                  >
                    {block.collapsed ? <ChevronRight className="w-3 h-3 shrink-0" /> : <ChevronDown className="w-3 h-3 shrink-0" />}
                    <ImageIcon className="w-3 h-3 text-pink-400 shrink-0" />
                    <span className="truncate max-w-[125px]">{block.filename}</span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {!block.collapsed && !portalTarget && (
                      <div className="flex items-center rounded border border-slate-300 dark:border-slate-700 overflow-hidden">
                        {IMAGE_SIZE_LABELS.map(item => (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => updateBlock(id, block.id, { previewSize: item.key })}
                            className={`px-1 py-0 text-[9px] leading-4 ${
                              sizeKey === item.key
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                            }`}
                            title={`图片预览尺寸：${item.label}`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <span className="text-[9px] text-slate-500">不导出</span>
                  </div>
                </div>
                {!block.collapsed && (
                  block.src ? (
                    <img
                      src={block.src}
                      alt={block.description || block.filename}
                      className={`w-full ${IMAGE_SIZE_CLASSES[sizeKey]} object-contain rounded bg-black/20`}
                    />
                  ) : (
                    <div className="text-[10px] text-center py-3 rounded bg-slate-200/60 dark:bg-slate-900/60 text-slate-400">
                      {block.assetPath ? `未加载本地资源：${block.assetPath}` : '暂无图片预览'}
                    </div>
                  )
                )}
                <input
                  type="text"
                  readOnly={Boolean(portalTarget)}
                  value={block.description}
                  onChange={e => !portalTarget && updateBlock(id, block.id, { description: e.target.value })}
                  placeholder={block.filename}
                  className="w-full text-[11px] px-2 py-1 rounded bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 read-only:opacity-75"
                />
              </div>
            );
          })}

        </div>

        {/* Custom named ports rendered outside scroll container so handles sit cleanly on card border */}
        {(inPorts.length > 0 || outPorts.length > 0) && (
          <div className="px-2.5 py-2 border-t border-slate-200 dark:border-slate-800 space-y-1 nodrag">
            {inPorts.map(p => {
              const connected = edges.find(e => e.target === id && e.targetHandle === p.id);
              return (
                <div key={p.id} className="relative flex items-center justify-between text-[11px] text-cyan-500 dark:text-cyan-400 pl-2">
                  <Handle
                    type="target"
                    position={Position.Left}
                    id={p.id}
                    className="!w-2.5 !h-2.5 !bg-cyan-400 !border !border-[#0d1117]"
                    style={{ left: -18 }}
                  />
                  <span className="truncate">← {p.label}</span>
                  {connected && (
                    <button
                      type="button"
                      onClick={() => focusNode(connected.source)}
                      className="text-slate-400 hover:text-cyan-400 p-0.5"
                      title="跳转到上游节点"
                    >
                      <Crosshair className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
            {outPorts.map(p => {
              const connected = edges.find(e => e.source === id && e.sourceHandle === p.id);
              return (
                <div key={p.id} className="relative flex items-center justify-between text-[11px] text-amber-500 dark:text-amber-400 pr-2">
                  {connected ? (
                    <button
                      type="button"
                      onClick={() => focusNode(connected.target)}
                      className="text-slate-400 hover:text-amber-400 p-0.5"
                      title="跳转到下游节点"
                    >
                      <Crosshair className="w-3 h-3" />
                    </button>
                  ) : <span />}
                  <span className="truncate">{p.label} →</span>
                  <Handle
                    type="source"
                    position={Position.Right}
                    id={p.id}
                    className="!w-2.5 !h-2.5 !bg-amber-400 !border !border-[#0d1117]"
                    style={{ right: -18 }}
                  />
                </div>
              );
            })}
          </div>
        )}
        </>
      )}
    </div>
  );
};
