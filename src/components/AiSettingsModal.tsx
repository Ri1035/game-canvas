import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { AI_PRESETS, listAiModels, type AiSettings } from '../services/aiClient';

interface AiSettingsModalProps {
  initialSettings: AiSettings;
  onSave: (settings: AiSettings) => Promise<void>;
  onClose: () => void;
}

export const AiSettingsModal: React.FC<AiSettingsModalProps> = ({
  initialSettings,
  onSave,
  onClose
}) => {
  const [draft, setDraft] = useState<AiSettings>(initialSettings);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(initialSettings);
  }, [initialSettings]);

  const applyPreset = (presetId: string) => {
    const preset = AI_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    setDraft(prev => ({
      ...prev,
      presetId: preset.id,
      baseUrl: preset.baseUrl,
      model: preset.defaultModel
    }));
    setModels([]);
    setStatusMsg('');
    setErrorMsg('');
  };

  const handleFetchModels = async () => {
    setLoadingModels(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const list = await listAiModels(draft.baseUrl, draft.apiKey);
      setModels(list);
      if (list.length > 0 && !draft.model.trim()) {
        setDraft(prev => ({ ...prev, model: list[0] }));
      }
      setStatusMsg(list.length > 0 ? `已拉取 ${list.length} 个可用模型` : '连接成功，服务未返回模型列表');
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      await onSave({
        ...draft,
        baseUrl: draft.baseUrl.trim(),
        apiKey: draft.apiKey.trim(),
        model: draft.model.trim()
      });
      onClose();
    } catch (err) {
      setErrorMsg(`保存设置失败：${String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const currentPreset = AI_PRESETS.find(p => p.id === draft.presetId);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold">模型服务设置</h3>
            <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              API Key 仅保存在本地独立配置，绝不写入 project.json
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">快捷预设</label>
            <div className="grid grid-cols-2 gap-2">
              {AI_PRESETS.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                    draft.presetId === p.id
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 hover:border-indigo-500/50'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
            {currentPreset && <p className="text-[11px] text-slate-400 mt-1.5">{currentPreset.hint}</p>}
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Base URL（OpenAI 兼容端点）</label>
            <input
              type="text"
              value={draft.baseUrl}
              onChange={e => setDraft(prev => ({ ...prev, baseUrl: e.target.value }))}
              placeholder="http://localhost:11434/v1"
              className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">API Key（本地模型可留空）</label>
            <div className="flex gap-1.5">
              <input
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                onChange={e => setDraft(prev => ({ ...prev, apiKey: e.target.value }))}
                placeholder="sk-..."
                className="flex-1 px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowKey(prev => !prev)}
                className="px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                title={showKey ? '隐藏密钥' : '显示密钥'}
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-slate-400">模型名称 (Model)</label>
              <button
                type="button"
                disabled={loadingModels}
                onClick={handleFetchModels}
                className="text-[11px] text-indigo-500 dark:text-indigo-400 hover:underline flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                拉取模型列表
              </button>
            </div>
            <input
              type="text"
              value={draft.model}
              onChange={e => setDraft(prev => ({ ...prev, model: e.target.value }))}
              placeholder="填写已安装或云端可用的模型名（如 deepseek-chat / gpt-4o-mini）"
              className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
            />
            {models.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {models.map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDraft(prev => ({ ...prev, model: m }))}
                    className={`px-2 py-0.5 rounded font-mono text-[10px] border ${
                      draft.model === m
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'border-slate-300 dark:border-slate-700 hover:border-indigo-500'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-slate-400">创造度 (Temperature)</label>
              <span className="font-mono text-[11px] text-slate-500">{draft.temperature.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.2}
              step={0.1}
              value={draft.temperature}
              onChange={e => setDraft(prev => ({ ...prev, temperature: parseFloat(e.target.value) }))}
              className="w-full accent-indigo-500"
            />
          </div>

          {statusMsg && <div className="text-[11px] text-emerald-500 dark:text-emerald-400">{statusMsg}</div>}
          {errorMsg && <div className="text-[11px] text-red-500 dark:text-red-400 break-words">{errorMsg}</div>}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50 dark:bg-[#0d1117]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
          >
            {saving ? '保存中...' : '保存设置'}
          </button>
        </div>
      </div>
    </div>
  );
};
