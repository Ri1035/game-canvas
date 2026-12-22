import React from 'react';
import { AlertTriangle, Download, RotateCcw } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { createStarterProject } from '../templates/starterTemplates';
import { recordBoundaryError } from '../utils/errorLog';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    };
  }

  componentDidCatch(error: unknown): void {
    recordBoundaryError(error);
  }

  private handleEmergencyExport = () => {
    try {
      const data = useProjectStore.getState().project;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `emergency_backup_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Last-resort safeguard
    }
  };

  private handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleResetDefault = () => {
    useProjectStore.getState().loadProjectData(createStarterProject('showcase'));
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="h-screen w-screen bg-[#0d1117] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl bg-[#161b22] border border-red-500/40 shadow-2xl p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-red-400">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <div>
              <h2 className="text-base font-bold">界面发生异常，已启用崩溃保护</h2>
              <p className="text-xs text-slate-400">内存中的项目数据仍保留，请先导出备份或尝试恢复。</p>
            </div>
          </div>
          <pre className="p-3 rounded-lg bg-[#0d1117] border border-slate-800 text-[11px] font-mono text-red-300 overflow-auto max-h-40 whitespace-pre-wrap">
            {this.state.errorMessage}
          </pre>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleEmergencyExport}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> 导出紧急备份 (.json)
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> 重试渲染画布
            </button>
            <button
              type="button"
              onClick={this.handleResetDefault}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
            >
              恢复引导示例
            </button>
          </div>
        </div>
      </div>
    );
  }
}
