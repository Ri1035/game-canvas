import React from 'react';
import { AtSign, X } from 'lucide-react';
import type { RefOption } from '../utils/refOptions';

interface RefPickerPopoverProps {
  options: RefOption[];
  query: string;
  activeIndex: number;
  positionStyle?: React.CSSProperties;
  onChangeActiveIndex: (idx: number) => void;
  onSelect: (token: string) => void;
  onClose: () => void;
  onQueryChange?: (q: string) => void;
  showSearchInput?: boolean;
}

export const RefPickerPopover: React.FC<RefPickerPopoverProps> = ({
  options,
  query,
  activeIndex,
  positionStyle,
  onChangeActiveIndex,
  onSelect,
  onClose,
  onQueryChange,
  showSearchInput = false
}) => (
  <div
    onClick={e => e.stopPropagation()}
    onMouseDown={e => {
      // Keep focus in the triggering input/textarea unless clicking inside the search input
      if ((e.target as HTMLElement).tagName !== 'INPUT') {
        e.preventDefault();
      }
    }}
    style={positionStyle}
    className="fixed z-[70] w-80 rounded-xl bg-white dark:bg-[#161b22] border border-cyan-500/60 shadow-2xl overflow-hidden flex flex-col max-h-64"
  >
    <div className="px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 shrink-0 bg-slate-50 dark:bg-[#0d1117]">
      <AtSign className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
      {showSearchInput && onQueryChange ? (
        <input
          type="text"
          data-ignore-tsv-paste="true"
          autoFocus
          value={query}
          onChange={e => onQueryChange(e.target.value)}
          placeholder="筛选节点 ID / 标题 / 表行..."
          className="flex-1 bg-transparent text-xs focus:outline-none"
        />
      ) : (
        <span className="flex-1 text-[11px] font-mono text-slate-500 dark:text-slate-300 truncate">
          {query ? `@${query}` : '输入关键词筛选，↑/↓ 选择，Enter 插入'}
        </span>
      )}
      <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-200 p-0.5" title="关闭 (Esc)">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
    <div className="flex-1 min-h-0 overflow-y-auto p-1 space-y-0.5 text-xs">
      {options.length === 0 ? (
        <div className="text-center text-slate-400 py-4 text-[11px]">无匹配引用</div>
      ) : (
        options.map((opt, idx) => (
          <button
            key={opt.token}
            type="button"
            onMouseEnter={() => onChangeActiveIndex(idx)}
            onClick={() => onSelect(opt.token)}
            className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
              idx === activeIndex ? 'bg-cyan-500/20 text-slate-900 dark:text-white' : 'hover:bg-cyan-500/10'
            }`}
          >
            <div className="min-w-0 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
              <span className="truncate font-mono text-[11px]">{opt.label}</span>
            </div>
            <span className="text-[10px] text-slate-400 shrink-0 max-w-[96px] truncate">{opt.meta}</span>
          </button>
        ))
      )}
    </div>
  </div>
);
