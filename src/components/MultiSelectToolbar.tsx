import React from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  Copy,
  CopyPlus,
  Group,
  Lock,
  Trash2,
  Unlock,
  X
} from 'lucide-react';
import { DEV_STATUS_META, type DevStatus } from '../types/schema';
import type { NodeAlignMode, NodeDistributeAxis } from '../utils/multiSelectUtils';

interface MultiSelectToolbarProps {
  selectedCount: number;
  topLevelCount: number;
  regularNodeCount: number;
  allLocked: boolean;
  onAlign: (mode: NodeAlignMode) => void;
  onDistribute: (axis: NodeDistributeAxis) => void;
  onWrapGroup: () => void;
  onBatchStatus: (status: DevStatus) => void;
  onBatchToggleLock: () => void;
  onCopy: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClearSelection: () => void;
}

export const MultiSelectToolbar: React.FC<MultiSelectToolbarProps> = ({
  selectedCount,
  topLevelCount,
  regularNodeCount,
  allLocked,
  onAlign,
  onDistribute,
  onWrapGroup,
  onBatchStatus,
  onBatchToggleLock,
  onCopy,
  onDuplicate,
  onDelete,
  onClearSelection
}) => {
  if (selectedCount < 2) return null;

  const canAlign = topLevelCount >= 2;
  const canDistribute = topLevelCount >= 3;
  const btnCls =
    'p-1.5 rounded-md hover:bg-indigo-500/15 text-slate-600 dark:text-slate-300 hover:text-indigo-500 dark:hover:text-indigo-300 disabled:opacity-30 disabled:pointer-events-none transition-colors';

  return (
    <div
      data-testid="multiselect-toolbar"
      className="absolute top-12 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#161b22]/95 backdrop-blur-md border border-indigo-500/35 shadow-xl text-xs max-w-[96%] flex-wrap"
    >
      <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-semibold whitespace-nowrap">
        已选 {selectedCount} 项
      </span>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* 6-way alignment */}
      <div className="flex items-center gap-0.5" role="group" aria-label="多节点对齐">
        <button
          type="button"
          disabled={!canAlign}
          onClick={() => onAlign('left')}
          className={btnCls}
          title="左对齐"
          aria-label="左对齐"
        >
          <AlignStartVertical className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canAlign}
          onClick={() => onAlign('centerX')}
          className={btnCls}
          title="水平居中对齐"
          aria-label="水平居中对齐"
        >
          <AlignCenterVertical className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canAlign}
          onClick={() => onAlign('right')}
          className={btnCls}
          title="右对齐"
          aria-label="右对齐"
        >
          <AlignEndVertical className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canAlign}
          onClick={() => onAlign('top')}
          className={btnCls}
          title="顶部对齐"
          aria-label="顶部对齐"
        >
          <AlignStartHorizontal className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canAlign}
          onClick={() => onAlign('centerY')}
          className={btnCls}
          title="垂直居中对齐"
          aria-label="垂直居中对齐"
        >
          <AlignCenterHorizontal className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canAlign}
          onClick={() => onAlign('bottom')}
          className={btnCls}
          title="底部对齐"
          aria-label="底部对齐"
        >
          <AlignEndHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* 2-way equal distribution */}
      <div className="flex items-center gap-0.5" role="group" aria-label="等距分布">
        <button
          type="button"
          disabled={!canDistribute}
          onClick={() => onDistribute('horizontal')}
          className={btnCls}
          title={canDistribute ? '水平等距分布' : '至少选中 3 个独立节点可水平等距分布'}
          aria-label="水平等距分布"
        >
          <AlignHorizontalSpaceAround className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canDistribute}
          onClick={() => onDistribute('vertical')}
          className={btnCls}
          title={canDistribute ? '垂直等距分布' : '至少选中 3 个独立节点可垂直等距分布'}
          aria-label="垂直等距分布"
        >
          <AlignVerticalSpaceAround className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* Group wrap & batch status / lock */}
      {regularNodeCount >= 1 && (
        <>
          <button
            type="button"
            onClick={onWrapGroup}
            className="px-2 py-1 rounded-md hover:bg-indigo-500/15 text-slate-700 dark:text-slate-200 flex items-center gap-1 whitespace-nowrap"
            title="将选中节点一键套入新画布分组框"
          >
            <Group className="w-3.5 h-3.5 text-indigo-400" />
            <span>套入分组</span>
          </button>

          <select
            defaultValue=""
            onChange={e => {
              const val = e.target.value as DevStatus;
              if (val) {
                onBatchStatus(val);
                e.target.value = '';
              }
            }}
            aria-label="批量修改开发状态"
            className="px-1.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="" disabled>
              批量改状态...
            </option>
            {(Object.keys(DEV_STATUS_META) as DevStatus[]).map(st => (
              <option key={st} value={st}>
                {DEV_STATUS_META[st].label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onBatchToggleLock}
            className={btnCls}
            title={allLocked ? '批量解除红线锁定' : '批量设为红线锁定'}
            aria-label="批量切换红线锁"
          >
            {allLocked ? (
              <Unlock className="w-3.5 h-3.5 text-amber-500" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-rose-400" />
            )}
          </button>
        </>
      )}

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* Copy / Duplicate / Delete */}
      <button
        type="button"
        onClick={onCopy}
        className={btnCls}
        title="复制选中节点 (Ctrl+C，可跨画布粘贴)"
        aria-label="复制选中节点"
      >
        <Copy className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onDuplicate}
        className={btnCls}
        title="原地创建副本 (Ctrl+D)"
        aria-label="原地创建副本"
      >
        <CopyPlus className="w-3.5 h-3.5 text-cyan-500" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="p-1.5 rounded-md hover:bg-rose-500/15 text-slate-500 hover:text-rose-500 transition-colors"
        title="批量删除选中节点 (Delete)"
        aria-label="批量删除选中节点"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onClearSelection}
        className="p-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-400"
        title="取消多选"
        aria-label="取消多选"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
