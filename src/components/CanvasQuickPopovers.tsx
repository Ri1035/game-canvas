import React from 'react';
import { X } from 'lucide-react';
import type { ConnectOrigin } from '../store/useProjectStore';
import { NODE_TEMPLATES } from '../templates/starterTemplates';
import { EDGE_TEMPLATES, NODE_TYPE_META } from '../types/schema';

export interface EdgeQuickEditState {
  edgeId: string;
  screenX: number;
  screenY: number;
  draftLabel: string;
}

export interface QuickAddMenuState {
  screenX: number;
  screenY: number;
  flowPos: { x: number; y: number };
  origin: ConnectOrigin;
}

interface EdgeQuickEditPopoverProps {
  state: EdgeQuickEditState;
  onChangeLabel: (label: string) => void;
  onCommit: () => void;
  onApplyTemplate: (templateId: string, templateLabel: string) => void;
  onClose: () => void;
}

export const EdgeQuickEditPopover: React.FC<EdgeQuickEditPopoverProps> = ({
  state,
  onChangeLabel,
  onCommit,
  onApplyTemplate,
  onClose
}) => (
  <div
    style={{ left: state.screenX, top: state.screenY }}
    className="fixed z-40 w-68 rounded-xl bg-white/95 dark:bg-[#161b22]/95 backdrop-blur border border-indigo-500/50 shadow-2xl p-2.5 space-y-2 text-xs"
    onClick={e => e.stopPropagation()}
  >
    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-300">
      <span>编辑连线标签与样式</span>
      <button
        type="button"
        onClick={onClose}
        className="text-slate-400 hover:text-slate-200"
        aria-label="关闭连线速编框"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
    <div className="flex gap-1.5">
      <input
        autoFocus
        type="text"
        value={state.draftLabel}
        onChange={e => onChangeLabel(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onCommit();
          } else if (e.key === 'Escape') {
            onClose();
          }
        }}
        placeholder="输入跳转条件或数据说明..."
        className="flex-1 min-w-0 px-2 py-1 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
      />
      <button
        type="button"
        onClick={onCommit}
        className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0"
      >
        确定
      </button>
    </div>
    <div className="flex items-center gap-1 flex-wrap">
      {EDGE_TEMPLATES.map(tpl => (
        <button
          key={tpl.id}
          type="button"
          onClick={() => onApplyTemplate(tpl.id, tpl.label)}
          className="px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 hover:border-indigo-500 text-[10px] flex items-center gap-1"
        >
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: tpl.color }} />
          <span>{tpl.label}</span>
        </button>
      ))}
    </div>
  </div>
);

interface QuickAddConnectMenuProps {
  menu: QuickAddMenuState;
  onPickTemplate: (templateId: string) => void;
  onClose: () => void;
}

export const QuickAddConnectMenu: React.FC<QuickAddConnectMenuProps> = ({
  menu,
  onPickTemplate,
  onClose
}) => (
  <div
    className="fixed z-40 w-56 rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl p-2 space-y-1"
    style={{ left: menu.screenX, top: menu.screenY }}
  >
    <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-slate-400">
      <span>速建节点并连线</span>
      <button type="button" onClick={onClose} className="hover:text-slate-200">
        <X className="w-3 h-3" />
      </button>
    </div>
    {NODE_TEMPLATES.map(tpl => {
      const meta = NODE_TYPE_META[tpl.category];
      return (
        <button
          key={tpl.id}
          type="button"
          onClick={() => onPickTemplate(tpl.id)}
          className="w-full px-2 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left text-xs flex items-center gap-2"
        >
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
          <span className="truncate">{tpl.name}</span>
        </button>
      );
    })}
  </div>
);
