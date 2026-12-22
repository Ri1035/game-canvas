import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode2,
  GitCompareArrows,
  Loader2,
  RotateCcw,
  Send,
  Settings,
  ShieldAlert,
  Square,
  Stethoscope,
  Wand2
} from 'lucide-react';
import { buildAgentConnectPrompt } from '../services/agentBridge';
import { cancelAiStream, requestChatCompletionStream, type AiSettings, type ChatMessage } from '../services/aiClient';
import {
  AGENT_SYSTEM_PROMPT,
  applyCanvasPatch,
  extractJsonPatch,
  hasPatchMutations,
  lintProject,
  serializeCanvasContext,
  type LintIssue,
  type PatchApplyStats,
  type TaskPromptMode
} from '../services/canvasAgent';
import { computeProjectDelta } from '../utils/markdownExporter';
import { useProjectStore } from '../store/useProjectStore';

interface AssistantPanelProps {
  settings: AiSettings;
  projectDir: string | null;
  bridgeActive: boolean;
  agentBridgeEnabled: boolean;
  onOpenSettings: () => void;
  onOpenAgentSettings: () => void;
  onExportTaskPrompt: (mode?: TaskPromptMode) => void;
  onJumpToIssue: (issue: LintIssue) => void;
  onNotify: (msg: string) => void;
}

interface FeedEntry {
  id: string;
  role: 'user' | 'assistant' | 'error' | 'lint';
  text: string;
  stats?: PatchApplyStats;
  issues?: LintIssue[];
}

const uid = () => Math.random().toString(36).slice(2, 9);

function formatStats(stats: PatchApplyStats): string {
  const parts: string[] = [];
  if (stats.createdNodes) parts.push(`+${stats.createdNodes} 节点`);
  if (stats.updatedNodes) parts.push(`~${stats.updatedNodes} 更新`);
  if (stats.deletedNodes) parts.push(`-${stats.deletedNodes} 节点`);
  if (stats.createdEdges) parts.push(`+${stats.createdEdges} 连线`);
  if (stats.deletedEdges) parts.push(`-${stats.deletedEdges} 连线`);
  if (stats.skippedLocked) parts.push(`已跳过 ${stats.skippedLocked} 个红线节点`);
  if (stats.layouted) parts.push('已自动排版');
  return parts.join(' · ') || '无实际变更';
}

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  settings,
  projectDir,
  bridgeActive,
  agentBridgeEnabled,
  onOpenSettings,
  onOpenAgentSettings,
  onExportTaskPrompt,
  onJumpToIssue,
  onNotify
}) => {
  const { project, selectedNodeId, undo, past } = useProjectStore();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);
  const cancelledRef = useRef(false);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const [feed, setFeed] = useState<FeedEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: '外部 Agent 可直接复制上方提示词连接 .agent_bridge 信箱（免配置模型）；也可在右上齿轮配置内置直连模型，或离线使用「本地静态体检 / 导出施工包」。'
    }
  ]);

  const connectPrompt = buildAgentConnectPrompt(projectDir);
  const deltaInfo = useMemo(() => computeProjectDelta(project), [project]);
  const deltaCount =
    deltaInfo.addedShortIds.length + deltaInfo.modifiedShortIds.length + deltaInfo.removedEntries.length;
  const bridgeStatusLabel = bridgeActive
    ? '监听中'
    : !agentBridgeEnabled
      ? '已关闭'
      : !projectDir
        ? '未绑目录'
        : '预览模式';
  const bridgeStatusClass = bridgeActive
    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      // 卸载面板时中止正在进行的流式请求，避免悬空回调与连接泄漏
      cancelledRef.current = true;
      const reqId = activeRequestIdRef.current;
      activeRequestIdRef.current = null;
      if (reqId) void cancelAiStream(reqId);
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const handleCopyConnectPrompt = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(connectPrompt);
      } else {
        throw new Error('clipboard api unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = connectPrompt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setPromptCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setPromptCopied(false);
      copyTimerRef.current = null;
    }, 1800);
    onNotify(projectDir ? '已复制外部 Agent 接入提示词，粘贴到你的 Agent 即可连接' : '已复制接入提示词模板（绑定项目目录后会自动填入真实路径）');
  };

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [feed.length, streamingText, busy]);

  const handleStop = () => {
    cancelledRef.current = true;
    const reqId = activeRequestIdRef.current;
    activeRequestIdRef.current = null;
    if (reqId) {
      void cancelAiStream(reqId);
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    const partial = streamingText.trim();
    setStreamingText('');
    if (partial) {
      setFeed(prev => [
        ...prev,
        {
          id: uid(),
          role: 'assistant',
          text: `${partial}\n\n（已停止输出，未应用画布补丁）`
        }
      ]);
    }
  };

  const sendPrompt = async (userLabel: string, instruction: string) => {
    if (busy) return;
    cancelledRef.current = false;
    const controller = new AbortController();
    const requestId = `stream_${Date.now()}_${uid()}`;
    abortRef.current = controller;
    activeRequestIdRef.current = requestId;
    setBusy(true);
    setStreamingText('');
    setFeed(prev => [...prev, { id: uid(), role: 'user', text: userLabel }]);

    try {
      const ctx = serializeCanvasContext(useProjectStore.getState().project, useProjectStore.getState().selectedNodeId);
      const messages: ChatMessage[] = [
        { role: 'system', content: AGENT_SYSTEM_PROMPT },
        { role: 'user', content: `【当前画布上下文】\n${ctx}\n\n【用户指令】\n${instruction}` }
      ];
      const raw = await requestChatCompletionStream(
        settings,
        messages,
        chunk => {
          if (!cancelledRef.current) {
            setStreamingText(prev => prev + chunk);
          }
        },
        controller.signal,
        requestId
      );
      if (cancelledRef.current) return;
      const envelope = extractJsonPatch(raw);
      const mutated = hasPatchMutations(envelope.patch);
      const stats = mutated ? applyCanvasPatch(envelope.patch) : undefined;
      setStreamingText('');
      setFeed(prev => [
        ...prev,
        {
          id: uid(),
          role: 'assistant',
          text: envelope.reply,
          stats
        }
      ]);
      if (mutated && stats) {
        onNotify(`画布已更新：${formatStats(stats)}（可 Ctrl+Z 撤销）`);
      }
    } catch (err) {
      if (cancelledRef.current) return;
      setStreamingText('');
      setFeed(prev => [
        ...prev,
        {
          id: uid(),
          role: 'error',
          text: `${String(err)}`
        }
      ]);
    } finally {
      // 仅当仍是当前活跃请求时才复位引用，防止「停止后立刻重发」时旧请求清空新请求句柄
      if (activeRequestIdRef.current === requestId) {
        abortRef.current = null;
        activeRequestIdRef.current = null;
        if (!cancelledRef.current) {
          setBusy(false);
        }
      }
    }
  };

  const handleRunExpand = () => {
    if (!selectedNodeId) {
      onNotify('请先在画布中选中一个节点再扩写');
      return;
    }
    const active = project.canvases.find(c => c.id === project.activeCanvasId);
    const node = active?.nodes.find(n => n.id === selectedNodeId);
    if (!node) return;
    sendPrompt(
      `扩写节点 ${node.data.shortId}`,
      `请针对选中节点 [${node.data.shortId}] "${node.data.title}" 进行细化扩写，完善规则说明，并补全或追加结构化表格行（使用 update_nodes 精确更新该节点）。`
    );
  };

  const handleRunGenerate = () => {
    const idea = input.trim();
    if (!idea) {
      onNotify('请先在下方输入框写下一句话玩法灵感');
      return;
    }
    setInput('');
    sendPrompt(
      `灵感建图：${idea}`,
      `根据以下玩法灵感批量设计完整的模块节点骨架（包含核心流程、关键机制、UI/数值表），用 create_nodes（带 tempId）和 create_edges 互连，并设置 auto_layout: "LR"：\n${idea}`
    );
  };

  const handleRunLintLocal = () => {
    const issues = lintProject(useProjectStore.getState().project);
    setFeed(prev => [
      ...prev,
      {
        id: uid(),
        role: 'lint',
        text: issues.length === 0 ? '静态体检完成：未发现孤岛节点、死胡同 UI、断链或重复短 ID。' : `静态体检发现 ${issues.length} 个待检查项（点击条目可定位节点）：`,
        issues
      }
    ]);
  };

  const handleRunLintFix = () => {
    const issues = lintProject(useProjectStore.getState().project);
    const summary = issues.length
      ? issues.map(i => `- [${i.severity}] ${i.canvasName} ${i.shortId ?? ''}: ${i.message}`).join('\n')
      : '静态规则暂无告警，请从策划完整性角度检查。';
    sendPrompt(
      '全图逻辑体检与修补',
      `请基于以下静态体检报告和画布上下文，识别缺失的跳转、边界条件或闭环问题，并通过 patch 给出必要的补充节点/连线修补（无须删除原有节点）：\n${summary}`
    );
  };

  const handleRunBalanceCheck = () => {
    sendPrompt(
      '跨表格数值验算',
      '请读取当前画布中的所有表格数值，估算核心节奏/击杀回合数或资源产出平衡，检查潜在异常值，在 reply 中给出简洁验算结论，并在合适位置新建一个 note 节点记录验算报告。'
    );
  };

  const handleSendInput = () => {
    const text = input.trim();
    if (!text) return;
    setInput('');
    sendPrompt(text, text);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Model bar */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#0d1117]/60">
        <div className="min-w-0">
          <div className="text-[11px] font-mono truncate text-slate-700 dark:text-slate-200">
            {settings.model.trim() || '未配置内置模型（可选）'}
          </div>
          <div className="text-[10px] truncate text-slate-400">
            {settings.model.trim() ? settings.baseUrl : '仅内置对话需要；外部 Agent 可直接用下方提示词'}
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 shrink-0"
          title="模型服务设置"
        >
          <Settings className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
        </button>
      </div>

      {/* External Agent quick-connect prompt */}
      <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 bg-indigo-500/[0.04] space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Bot className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="text-[11px] font-semibold truncate">外部 Agent 接入提示词</span>
            <span className={`text-[9px] px-1.5 py-0.5 rounded-full border shrink-0 font-medium ${bridgeStatusClass}`}>
              {bridgeStatusLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPromptExpanded(prev => !prev)}
            className="text-[10px] text-slate-400 hover:text-indigo-400 flex items-center gap-0.5 shrink-0"
            title={promptExpanded ? '收起预览' : '展开完整提示词'}
          >
            {promptExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            {promptExpanded ? '收起' : '展开'}
          </button>
        </div>
        <pre
          className={`p-2 rounded-lg bg-white dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-all overflow-y-auto leading-relaxed select-all ${
            promptExpanded ? 'max-h-56' : 'max-h-16'
          }`}
        >
          {connectPrompt}
        </pre>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyConnectPrompt}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            {promptCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {promptCopied ? '已复制，去粘贴吧' : '复制提示词'}
          </button>
          <button
            type="button"
            onClick={onOpenAgentSettings}
            className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300 shrink-0"
            title="打开 Agent 协作设置"
          >
            信箱设置
          </button>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleRunExpand}
            className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] hover:bg-indigo-500/15 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center gap-1.5 disabled:opacity-45"
          >
            <Wand2 className="w-3 h-3 text-indigo-400 shrink-0" />
            <span className="truncate">扩写选中节点</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRunGenerate}
            className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] hover:bg-cyan-500/15 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center gap-1.5 disabled:opacity-45"
          >
            <Wand2 className="w-3 h-3 text-cyan-400 shrink-0" />
            <span className="truncate">灵感批量建图</span>
          </button>
          <button
            type="button"
            onClick={handleRunLintLocal}
            className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] hover:bg-amber-500/15 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center gap-1.5"
          >
            <Stethoscope className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="truncate">本地静态体检</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRunLintFix}
            className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] hover:bg-amber-500/15 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center gap-1.5 disabled:opacity-45"
          >
            <ShieldAlert className="w-3 h-3 text-orange-400 shrink-0" />
            <span className="truncate">体检并修补</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRunBalanceCheck}
            className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] hover:bg-emerald-500/15 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center gap-1.5 disabled:opacity-45"
          >
            <Calculator className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="truncate">跨表数值验算</span>
          </button>
          <button
            type="button"
            onClick={() => onExportTaskPrompt('auto')}
            className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] hover:bg-purple-500/15 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center gap-1.5"
          >
            <FileCode2 className="w-3 h-3 text-purple-400 shrink-0" />
            <span className="truncate">导出施工包</span>
          </button>
        </div>
        <button
          type="button"
          onClick={() => onExportTaskPrompt('delta')}
          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1117] hover:bg-indigo-500/15 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center justify-between gap-2"
          title="仅按上次「导出 MD」后的新增/修改/删除差异定向生成 TASK_PROMPT.md 并预估 Token"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <GitCompareArrows className="w-3 h-3 text-indigo-400 shrink-0" />
            <span className="truncate">增量施工包 (CHANGES)</span>
          </span>
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
              !deltaInfo.hasBaseline
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                : deltaCount > 0
                  ? 'bg-indigo-500/20 text-indigo-500 dark:text-indigo-300'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {!deltaInfo.hasBaseline ? '未建基线' : deltaCount > 0 ? `${deltaCount} 项变更` : '无变更'}
          </span>
        </button>
      </div>

      {/* Feed */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
        {feed.map(entry => {
          if (entry.role === 'user') {
            return (
              <div key={entry.id} className="ml-6 rounded-xl px-3 py-2 bg-indigo-600/20 border border-indigo-500/30 text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                {entry.text}
              </div>
            );
          }
          if (entry.role === 'error') {
            return (
              <div key={entry.id} className="rounded-xl px-3 py-2 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 whitespace-pre-wrap break-words">
                {entry.text}
              </div>
            );
          }
          if (entry.role === 'lint') {
            return (
              <div key={entry.id} className="rounded-xl p-2.5 bg-slate-100 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200">{entry.text}</div>
                {entry.issues?.map(issue => (
                  <button
                    key={issue.id}
                    type="button"
                    disabled={!issue.nodeId}
                    onClick={() => onJumpToIssue(issue)}
                    className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800 hover:border-amber-500/50 text-left flex items-start gap-1.5 disabled:opacity-60"
                  >
                    <AlertTriangle className={`w-3 h-3 mt-0.5 shrink-0 ${issue.severity === 'error' ? 'text-red-400' : 'text-amber-400'}`} />
                    <div className="min-w-0 text-[11px]">
                      <div className="font-mono text-indigo-500 dark:text-indigo-400">
                        {issue.shortId ?? issue.canvasName}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">{issue.message}</div>
                    </div>
                  </button>
                ))}
              </div>
            );
          }
          return (
            <div key={entry.id} className="rounded-xl p-2.5 bg-slate-100 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="whitespace-pre-wrap text-slate-700 dark:text-slate-200 leading-relaxed">{entry.text}</div>
              {entry.stats && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                    {formatStats(entry.stats)}
                  </span>
                  <button
                    type="button"
                    disabled={!past.length}
                    onClick={undo}
                    className="text-[10px] px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 flex items-center gap-1 disabled:opacity-40"
                  >
                    <RotateCcw className="w-2.5 h-2.5" /> 撤销
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {busy && (
          <div className="rounded-xl p-2.5 bg-slate-100 dark:bg-[#0d1117] border border-indigo-500/40 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[10px] text-indigo-500 dark:text-indigo-400">
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                {streamingText ? '正在流式生成...' : '正在等待模型响应...'}
              </span>
              <button
                type="button"
                onClick={handleStop}
                className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-red-500/20 hover:text-red-400 flex items-center gap-1"
                title="停止输出"
              >
                <Square className="w-2.5 h-2.5 fill-current" /> 停止
              </button>
            </div>
            {streamingText && (
              <div className="whitespace-pre-wrap break-words text-[11px] font-mono text-slate-600 dark:text-slate-300 max-h-48 overflow-y-auto leading-relaxed">
                {streamingText}
                <span className="inline-block w-1.5 h-3 ml-0.5 bg-indigo-400 animate-pulse align-middle" />
              </div>
            )}
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Input */}
      <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0d1117]/60">
        <div className="flex items-end gap-1.5">
          <textarea
            rows={2}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendInput();
              }
            }}
            placeholder="描述想法或修改指令（Enter 发送）..."
            className="flex-1 px-2.5 py-1.5 rounded-lg text-xs resize-none bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            disabled={busy || !input.trim()}
            onClick={handleSendInput}
            className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40 shrink-0"
            title="发送"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
