import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  History,
  Lock,
  Minimize2,
  Power,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Wand2,
  X
} from 'lucide-react';
import { APP_VERSION } from '../types/schema';
import type { AppPreferences } from '../hooks/useAppSettings';
import type { AiSettings } from '../services/aiClient';
import { buildAgentConnectPrompt } from '../services/agentBridge';
import { clearRuntimeErrors, getRuntimeErrors } from '../utils/errorLog';
import { clearRecoveryDraft, hasRecoveryDraft } from '../hooks/useAutoSave';

export type SettingsTab = 'general' | 'agent' | 'ai' | 'safety';

interface SettingsModalProps {
  initialTab?: SettingsTab;
  theme: 'dark' | 'light';
  autoSaveEnabled: boolean;
  prefs: AppPreferences;
  projectDir: string | null;
  bridgeActive: boolean;
  lastAgentSyncAt: string | null;
  aiSettings: AiSettings;
  onChangeTheme: (t: 'dark' | 'light') => void;
  onToggleAutoSave: () => void;
  onUpdatePrefs: (patch: Partial<AppPreferences>) => void;
  onOpenAiSettings: () => void;
  onOpenSnapshots: () => void;
  onReinitBridge: () => void;
  onQuitApp?: () => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

const SHORTCUTS = [
  ['Delete / Backspace', '删除选中节点或连线（遵守红线锁开关）'],
  ['右键画布 / 节点 / 连线', '打开自定义上下文菜单'],
  ['Ctrl+B / Ctrl+\\', '收起或展开左侧目录栏 / 右侧属性栏'],
  ['Ctrl+K', '打开全局命令面板与跨画布搜索（输入 > 仅筛命令）'],
  ['Ctrl+S', '立即保存项目'],
  ['Ctrl+Z / Ctrl+Y', '单步撤销 / 重做'],
  ['T', '追踪选中节点的上下游影响链 Trace'],
  ['Esc', '关闭菜单、弹窗或清除 Trace']
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = 'general',
  theme,
  autoSaveEnabled,
  prefs,
  projectDir,
  bridgeActive,
  lastAgentSyncAt,
  aiSettings,
  onChangeTheme,
  onToggleAutoSave,
  onUpdatePrefs,
  onOpenAiSettings,
  onOpenSnapshots,
  onReinitBridge,
  onQuitApp,
  onNotify,
  onClose
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [promptCopied, setPromptCopied] = useState(false);
  const [errorVersion, setErrorVersion] = useState(0);
  const [draftExists, setDraftExists] = useState(hasRecoveryDraft);
  const errors = getRuntimeErrors();
  void errorVersion;

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const bridgePath = projectDir ? `${projectDir}\\.agent_bridge` : null;
  const connectPrompt = buildAgentConnectPrompt(projectDir);

  const handleCopyPrompt = async () => {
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
    window.setTimeout(() => setPromptCopied(false), 1800);
    onNotify('已复制外部 Agent 接入提示词');
  };

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: '通用与保护', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: 'agent', label: 'Agent 协作', icon: <Bot className="w-3.5 h-3.5" /> },
    { id: 'ai', label: '模型服务', icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: 'safety', label: '崩溃与快捷键', icon: <ShieldAlert className="w-3.5 h-3.5" /> }
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-bold">全局设置</h3>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
              {APP_VERSION}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          <nav className="w-40 shrink-0 border-r border-slate-200 dark:border-slate-800 p-2.5 space-y-1 bg-slate-50/70 dark:bg-[#0d1117]/60">
            {tabs.map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2 transition-colors text-left ${
                  tab === t.id
                    ? 'bg-indigo-600/20 text-indigo-500 dark:text-indigo-300 font-semibold border border-indigo-500/30'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 border border-transparent'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </nav>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
            {tab === 'general' && (
              <>
                <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold flex items-center gap-1.5">
                      <Minimize2 className="w-3.5 h-3.5 text-indigo-400" />
                      关闭窗口时最小化到系统托盘（默认开启）
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      点右上角关闭键时隐藏到任务栏托盘后台运行，点击托盘图标或再次打开应用即可瞬间唤出；右键托盘图标可选择「完全退出」。
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !prefs.closeToTray;
                        onUpdatePrefs({ closeToTray: next });
                        onNotify(next ? '已开启：关闭窗口时隐藏到系统托盘运行' : '已关闭：关闭窗口时将直接退出程序');
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 transition-colors ${
                        prefs.closeToTray
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {prefs.closeToTray ? '已开启' : '已关闭'}
                    </button>
                    {onQuitApp && (
                      <button
                        type="button"
                        onClick={onQuitApp}
                        className="px-2.5 py-1 rounded-full border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-500 dark:text-red-400 text-[11px] font-semibold flex items-center gap-1 shrink-0"
                        title="立刻结束后台驻留并退出程序"
                      >
                        <Power className="w-3 h-3" /> 完全退出
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-rose-400" />
                      红线节点强锁定（默认开启）
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      开启后，已标为红线的节点必须先点锁解锁才能手动删除；关闭后删除时仍会弹出一次确认。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdatePrefs({ strictRedlineDelete: !prefs.strictRedlineDelete })}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 transition-colors ${
                      prefs.strictRedlineDelete
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {prefs.strictRedlineDelete ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">自动保存与草稿兜底</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      已绑定目录时 1.5s 原子写入 project.json；未绑定目录时自动存为本地恢复草稿防止误关丢失。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleAutoSave}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                      autoSaveEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {autoSaveEnabled ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">界面主题</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">默认暗黑工作台，可一键切换浅色模式。</div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeTheme('dark')}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                        theme === 'dark' ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      暗黑
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeTheme('light')}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                        theme === 'light' ? 'border-indigo-500 bg-indigo-500/20 text-indigo-600' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      浅色
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">侧栏与小地图显示</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      也可用 Ctrl+B / Ctrl+\ 折叠侧栏；画布较窄时小地图会自动隐藏避免遮挡。
                    </div>
                  </div>
                  <div className="flex gap-1.5 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() => onUpdatePrefs({ sidebarLeftOpen: !prefs.sidebarLeftOpen })}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                        prefs.sidebarLeftOpen ? 'border-indigo-500 bg-indigo-500/20 text-indigo-400' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      左栏：{prefs.sidebarLeftOpen ? '开' : '收'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePrefs({ sidebarRightOpen: !prefs.sidebarRightOpen })}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                        prefs.sidebarRightOpen ? 'border-indigo-500 bg-indigo-500/20 text-indigo-400' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      右栏：{prefs.sidebarRightOpen ? '开' : '收'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePrefs({ showMiniMap: !prefs.showMiniMap })}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                        prefs.showMiniMap ? 'border-indigo-500 bg-indigo-500/20 text-indigo-400' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      小地图：{prefs.showMiniMap ? '开' : '藏'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {tab === 'agent' && (
              <>
                <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">本地目录信箱桥接（免鉴权、零端口）</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      外部编码 Agent 只需读写 .agent_bridge/ 即可读取实时 state.json 并向 inbox/ 投递补丁 JSON；应用前自动存安全快照且支持单步 Ctrl+Z 撤回。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdatePrefs({ agentBridgeEnabled: !prefs.agentBridgeEnabled })}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                      prefs.agentBridgeEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {prefs.agentBridgeEnabled ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">桥接状态</span>
                    <span className={bridgeActive ? 'text-emerald-500 font-mono text-[11px]' : 'text-amber-500 font-mono text-[11px]'}>
                      {bridgeActive ? `监听中${lastAgentSyncAt ? ` · 最近同步 ${lastAgentSyncAt}` : ''}` : projectDir ? '未开启（或预览模式）' : '请先在顶栏「目录」绑定项目文件夹'}
                    </span>
                  </div>
                  {bridgePath && (
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-2 py-1 rounded bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800 text-[11px] truncate">
                        {bridgePath}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(bridgePath);
                          onNotify('已复制信箱路径');
                        }}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center gap-1 text-[11px] shrink-0"
                      >
                        <Copy className="w-3 h-3" /> 复制
                      </button>
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!projectDir}
                      onClick={onReinitBridge}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-500 dark:text-indigo-300 text-[11px] disabled:opacity-40"
                    >
                      立即写入 PROTOCOL.md 与 state.json
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">一键接入提示词（粘贴给外部 Agent）</span>
                    <button
                      type="button"
                      onClick={handleCopyPrompt}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0"
                    >
                      {promptCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {promptCopied ? '已复制' : '复制接入提示词'}
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-all max-h-40 overflow-y-auto leading-relaxed select-all">
                    {connectPrompt}
                  </pre>
                </div>

                <div className="text-[11px] text-slate-400 leading-relaxed space-y-1">
                  <div>· 不监听网络端口、无需 Token，天然无浏览器 CSRF 风险。</div>
                  <div>· 外部 Agent 可直接参考 .agent_bridge/PROTOCOL.md 投递补丁 JSON，执行结果写入 processed/*.result.json。</div>
                  <div>· 已锁定为红线的节点默认受保护，不会被外部 Agent 覆盖或删除。</div>
                </div>
              </>
            )}

            {tab === 'ai' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-[11px] text-slate-400">当前内置智能助手端点</div>
                  <div className="font-mono font-semibold text-sm">{aiSettings.model || '未配置模型'}</div>
                  <div className="font-mono text-[11px] text-slate-400 truncate">{aiSettings.baseUrl}</div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAiSettings();
                    }}
                    className="mt-2 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                  >
                    打开模型服务配置（API Key 独立存储）
                  </button>
                </div>
              </div>
            )}

            {tab === 'safety' && (
              <>
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">快照与恢复草稿</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      本地未绑定目录草稿：{draftExists ? '存在待恢复草稿' : '无'}
                    </div>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    {draftExists && (
                      <button
                        type="button"
                        onClick={() => {
                          clearRecoveryDraft();
                          setDraftExists(false);
                          onNotify('已清除本地恢复草稿');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-[11px]"
                      >
                        清除草稿
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSnapshots();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/40 text-purple-500 dark:text-purple-300 text-[11px] flex items-center gap-1"
                    >
                      <History className="w-3.5 h-3.5" /> 打开快照
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">最近异常记录（{errors.length}）</span>
                    {errors.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          clearRuntimeErrors();
                          setErrorVersion(v => v + 1);
                        }}
                        className="text-[11px] text-slate-400 hover:text-red-400 flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> 清空
                      </button>
                    )}
                  </div>
                  {errors.length === 0 ? (
                    <div className="text-[11px] text-emerald-500">本次运行暂无未捕获异常</div>
                  ) : (
                    <div className="max-h-28 overflow-y-auto space-y-1 font-mono text-[10px]">
                      {errors.map((err, i) => (
                        <div key={`${err.time}_${i}`} className="text-red-400 break-words">
                          [{err.time} {err.source}] {err.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold">快捷键速查</div>
                  <div className="grid grid-cols-1 gap-1">
                    {SHORTCUTS.map(([k, desc]) => (
                      <div key={k} className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800">
                        <kbd className="font-mono text-[11px] text-indigo-500 dark:text-indigo-400">{k}</kbd>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
