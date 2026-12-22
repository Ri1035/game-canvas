import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Crosshair, ExternalLink, Filter, Lock, Search, Table2, Unlock } from 'lucide-react';
import {
  DEV_STATUS_META,
  NODE_TYPE_META,
  type DevStatus,
  type NodeCategory
} from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import { isGroupNode } from '../utils/groupUtils';

interface GlobalTableViewProps {
  onJumpToNode: (canvasId: string, nodeId: string) => void;
  onOpenTableModal: (canvasId: string, nodeId: string, blockId: string) => void;
}

export const GlobalTableView: React.FC<GlobalTableViewProps> = ({
  onJumpToNode,
  onOpenTableModal
}) => {
  const { project, updateNodeInCanvas, batchUpdateNodeStatus } = useProjectStore();
  const [canvasFilter, setCanvasFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [onlyLocked, setOnlyLocked] = useState(false);
  const [sortBy, setSortBy] = useState<{ key: 'shortId' | 'title' | 'status' | 'canvasName'; asc: boolean } | null>(null);
  const [query, setQuery] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [batchStatus, setBatchStatus] = useState<DevStatus>('finalized');

  const toggleSort = (key: 'shortId' | 'title' | 'status' | 'canvasName') => {
    setSortBy(prev => (prev && prev.key === key ? { key, asc: !prev.asc } : { key, asc: true }));
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = project.canvases.flatMap(canvas =>
      canvas.nodes
        .filter(node => !isGroupNode(node))
        .map(node => {
          const isPortal = Boolean(node.data.portalTarget);
          const srcCanvas = isPortal
            ? project.canvases.find(c => c.id === node.data.portalTarget?.canvasId)
            : undefined;
          const srcNode = isPortal
            ? srcCanvas?.nodes.find(n => n.id === node.data.portalTarget?.nodeId)
            : undefined;
          const edgeCount = canvas.edges.filter(
            e => e.source === node.id || e.target === node.id
          ).length;
          const firstTable = node.data.blocks.find(b => b.kind === 'table');
          return {
            key: `${canvas.id}::${node.id}`,
            canvasId: canvas.id,
            canvasName: canvas.name,
            nodeId: node.id,
            shortId: node.data.shortId,
            title: isPortal && srcNode ? srcNode.data.title : node.data.title,
            category: isPortal && srcNode ? srcNode.data.category : node.data.category,
            status: isPortal && srcNode ? srcNode.data.status : node.data.status,
            locked: Boolean(isPortal && srcNode ? srcNode.data.locked : node.data.locked),
            isPortal,
            portalSourceLabel: isPortal ? `${srcCanvas?.name ?? '未知'} / ${srcNode?.data.shortId ?? '已删除'}` : undefined,
            mdCount: node.data.blocks.filter(b => b.kind === 'markdown').length,
            tableCount: node.data.blocks.filter(b => b.kind === 'table').length,
            imgCount: node.data.blocks.filter(b => b.kind === 'image').length,
            firstTableId: firstTable?.id,
            edgeCount
          };
        })
        .filter(item => {
          if (canvasFilter !== 'all' && item.canvasId !== canvasFilter) return false;
          if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
          if (statusFilter !== 'all' && item.status !== statusFilter) return false;
          if (onlyLocked && !item.locked) return false;
          if (q && !`${item.shortId} ${item.title} ${item.canvasName}`.toLowerCase().includes(q)) return false;
          return true;
        })
    );
    if (!sortBy) return list;
    return [...list].sort((a, b) => {
      const av = a[sortBy.key];
      const bv = b[sortBy.key];
      const cmp = av.localeCompare(bv, 'zh-CN');
      return sortBy.asc ? cmp : -cmp;
    });
  }, [project.canvases, canvasFilter, categoryFilter, statusFilter, onlyLocked, sortBy, query]);

  const toggleSelect = (key: string) => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllVisible = () => {
    const editableKeys = rows.filter(r => !r.isPortal).map(r => r.key);
    const allSelected = editableKeys.length > 0 && editableKeys.every(k => selectedKeys.has(k));
    setSelectedKeys(allSelected ? new Set() : new Set(editableKeys));
  };

  const handleBatchStatus = () => {
    const targets = rows
      .filter(r => !r.isPortal && selectedKeys.has(r.key))
      .map(r => ({ canvasId: r.canvasId, nodeId: r.nodeId }));
    if (!targets.length) return;
    batchUpdateNodeStatus(targets, batchStatus);
    setSelectedKeys(new Set());
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-slate-50 dark:bg-[#0d1117] overflow-hidden">
      {/* Filter & batch bar */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-200 mr-1">
            <Filter className="w-3.5 h-3.5 text-indigo-400" />
            <span>全局总表视图</span>
            <span className="text-[11px] font-mono text-slate-400">({rows.length})</span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="筛选 ID / 标题 / 画布..."
              className="pl-8 pr-2.5 py-1 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500 w-48"
            />
          </div>

          <select
            value={canvasFilter}
            onChange={e => setCanvasFilter(e.target.value)}
            className="px-2 py-1 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700"
          >
            <option value="all" className="bg-white dark:bg-[#161b22]">全部画布</option>
            {project.canvases.map(c => (
              <option key={c.id} value={c.id} className="bg-white dark:bg-[#161b22]">{c.name}</option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="px-2 py-1 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700"
          >
            <option value="all" className="bg-white dark:bg-[#161b22]">全部类型</option>
            {Object.values(NODE_TYPE_META).map(m => (
              <option key={m.type} value={m.type} className="bg-white dark:bg-[#161b22]">{m.label}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="px-2 py-1 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700"
          >
            <option value="all" className="bg-white dark:bg-[#161b22]">全部状态</option>
            {Object.entries(DEV_STATUS_META).map(([k, v]) => (
              <option key={k} value={k} className="bg-white dark:bg-[#161b22]">{v.label}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyLocked(prev => !prev)}
            className={`px-2.5 py-1 rounded-lg text-xs border flex items-center gap-1 transition-colors whitespace-nowrap ${
              onlyLocked
                ? 'bg-rose-500/20 border-rose-500/60 text-rose-500 dark:text-rose-300 font-semibold'
                : 'bg-slate-50 dark:bg-[#0d1117] border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:border-rose-500/50'
            }`}
            title="仅显示已锁定的红线规格节点"
          >
            <Lock className="w-3 h-3 shrink-0" />
            <span>仅红线</span>
          </button>
        </div>

        {selectedKeys.size > 0 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-indigo-500 dark:text-indigo-400 font-medium">已选 {selectedKeys.size} 项</span>
            <select
              value={batchStatus}
              onChange={e => setBatchStatus(e.target.value as DevStatus)}
              className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700"
            >
              {Object.entries(DEV_STATUS_META).map(([k, v]) => (
                <option key={k} value={k} className="bg-white dark:bg-[#161b22]">{v.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleBatchStatus}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
            >
              批量改状态
            </button>
          </div>
        )}
      </div>

      {/* Table body */}
      <div className="flex-1 overflow-auto p-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] overflow-hidden shadow-sm">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-[#1c222d] text-slate-500 dark:text-slate-400 text-left">
                <th className="w-10 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">
                  <input type="checkbox" onChange={toggleAllVisible} checked={rows.some(r => !r.isPortal) && rows.filter(r => !r.isPortal).every(r => selectedKeys.has(r.key))} />
                </th>
                <th className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 w-36 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('shortId')} className="inline-flex items-center gap-1 hover:text-indigo-400">
                    短 ID <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 min-w-[240px]">
                  <button type="button" onClick={() => toggleSort('title')} className="inline-flex items-center gap-1 hover:text-indigo-400">
                    节点标题 <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 w-44 whitespace-nowrap">类型</th>
                <th className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 w-28 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 hover:text-indigo-400">
                    开发状态 <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 w-40 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('canvasName')} className="inline-flex items-center gap-1 hover:text-indigo-400">
                    所属画布 <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 w-44 whitespace-nowrap">内容块 / 连线</th>
                <th className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 w-24 text-right whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-slate-400">
                    无匹配节点
                  </td>
                </tr>
              )}
              {rows.map(row => {
                const typeMeta = NODE_TYPE_META[row.category] ?? NODE_TYPE_META.note;
                return (
                  <tr
                    key={row.key}
                    className="border-b last:border-b-0 border-slate-200/70 dark:border-slate-800/70 hover:bg-slate-50 dark:hover:bg-[#1c222d]/45"
                  >
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        disabled={row.isPortal}
                        checked={selectedKeys.has(row.key)}
                        onChange={() => toggleSelect(row.key)}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono font-bold whitespace-nowrap" style={{ color: typeMeta.color }}>
                      <div className="inline-flex items-center gap-1.5">
                        <span>{row.shortId}</span>
                        {row.locked && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1 py-0.5 rounded bg-rose-500/20 text-rose-500 dark:text-rose-300"
                            title="红线规格"
                          >
                            <Lock className="w-2.5 h-2.5" /> 红线
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {row.isPortal ? (
                        <div className="flex items-center gap-1.5 text-indigo-500 dark:text-indigo-400">
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{row.title}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">→ {row.portalSourceLabel}</span>
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={row.title}
                          onChange={e => updateNodeInCanvas(row.canvasId, row.nodeId, { title: e.target.value })}
                          className="w-full min-w-[200px] bg-transparent px-1.5 py-0.5 rounded focus:bg-indigo-500/10 focus:outline-none text-slate-800 dark:text-slate-100"
                        />
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <select
                        disabled={row.isPortal}
                        value={row.category}
                        onChange={e => updateNodeInCanvas(row.canvasId, row.nodeId, { category: e.target.value as NodeCategory })}
                        className="w-full px-1.5 py-1 rounded bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-700 disabled:opacity-50"
                      >
                        {Object.values(NODE_TYPE_META).map(m => (
                          <option key={m.type} value={m.type} className="bg-white dark:bg-[#161b22]">{m.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        disabled={row.isPortal}
                        value={row.status}
                        onChange={e => updateNodeInCanvas(row.canvasId, row.nodeId, { status: e.target.value as DevStatus })}
                        className="w-full px-1.5 py-1 rounded bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-700 disabled:opacity-50"
                      >
                        {Object.entries(DEV_STATUS_META).map(([k, v]) => (
                          <option key={k} value={k} className="bg-white dark:bg-[#161b22]">{v.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                      {row.canvasName}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span>文{row.mdCount} 表{row.tableCount} 图{row.imgCount} / 线{row.edgeCount}</span>
                        {row.firstTableId && !row.isPortal && (
                          <button
                            type="button"
                            onClick={() => onOpenTableModal(row.canvasId, row.nodeId, row.firstTableId!)}
                            title="打开表格编辑"
                            className="text-cyan-500 hover:text-cyan-400"
                          >
                            <Table2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {!row.isPortal && (
                          <button
                            type="button"
                            onClick={() => updateNodeInCanvas(row.canvasId, row.nodeId, { locked: !row.locked })}
                            className={`p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 ${
                              row.locked ? 'text-rose-500 dark:text-rose-400' : 'text-slate-400 hover:text-rose-400'
                            }`}
                            title={row.locked ? '解除红线锁定' : '锁定为红线规格'}
                          >
                            {row.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onJumpToNode(row.canvasId, row.nodeId)}
                          className="px-2 py-1 rounded bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-500 dark:text-indigo-300 inline-flex items-center gap-1"
                        >
                          <Crosshair className="w-3 h-3" /> 定位
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
