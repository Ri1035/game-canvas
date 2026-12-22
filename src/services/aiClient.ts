import { Channel, invoke, isTauri } from '@tauri-apps/api/core';

export interface AiSettings {
  presetId: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiPreset {
  id: string;
  name: string;
  baseUrl: string;
  defaultModel: string;
  requiresKey: boolean;
  hint: string;
}

export const AI_PRESETS: AiPreset[] = [
  {
    id: 'ollama',
    name: 'Ollama (本地)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:7b',
    requiresKey: false,
    hint: '本地服务无需 API Key，确保已启动 ollama serve 并拉取模型。'
  },
  {
    id: 'lm_studio',
    name: 'LM Studio (本地)',
    baseUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    requiresKey: false,
    hint: '在 LM Studio Local Server 中开启服务后填入对应模型标识。'
  },
  {
    id: 'openai',
    name: 'OpenAI 兼容',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: true,
    hint: '支持任意兼容 /v1/chat/completions 协议的服务（如 OpenAI、DeepSeek、OneAPI、SiliconFlow 等）。'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    requiresKey: true,
    hint: '填入 DeepSeek API Key 即可使用，密钥仅保存在本地独立配置中。'
  }
];

export const DEFAULT_AI_SETTINGS: AiSettings = {
  presetId: 'ollama',
  baseUrl: 'http://localhost:11434/v1',
  apiKey: '',
  model: 'qwen2.5:7b',
  temperature: 0.4
};

const LOCAL_AI_SETTINGS_KEY = 'game_canvas_ai_settings_v1';

export async function loadAiSettings(): Promise<AiSettings> {
  if (isTauri()) {
    try {
      const s = await invoke<AiSettings>('load_ai_settings');
      return { ...DEFAULT_AI_SETTINGS, ...s };
    } catch {
      return DEFAULT_AI_SETTINGS;
    }
  }
  try {
    const raw = localStorage.getItem(LOCAL_AI_SETTINGS_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    return { ...DEFAULT_AI_SETTINGS, ...(JSON.parse(raw) as Partial<AiSettings>) };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export async function saveAiSettings(settings: AiSettings): Promise<void> {
  if (isTauri()) {
    await invoke('save_ai_settings', { settings });
    return;
  }
  try {
    localStorage.setItem(LOCAL_AI_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors in browser preview mode
  }
}

function normalizeUrl(baseUrl: string, suffix: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    throw new Error('Base URL 必须以 http:// 或 https:// 开头');
  }
  return `${clean}/${suffix.replace(/^\/+/, '')}`;
}

export async function listAiModels(baseUrl: string, apiKey: string): Promise<string[]> {
  if (isTauri()) {
    return invoke<string[]>('ai_list_models', { baseUrl, apiKey });
  }
  const url = normalizeUrl(baseUrl, 'models');
  const headers: Record<string, string> = {};
  if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
  const resp = await fetch(url, { headers });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`模型服务返回错误 ${resp.status}: ${text.slice(0, 300)}`);
  }
  const json = JSON.parse(text) as { data?: { id?: string }[] };
  return (json.data ?? [])
    .map(item => item.id)
    .filter((id): id is string => Boolean(id))
    .sort();
}

export async function requestChatCompletion(
  settings: AiSettings,
  messages: ChatMessage[]
): Promise<string> {
  if (!settings.model.trim()) {
    throw new Error('请先在设置中填写模型名称');
  }
  if (isTauri()) {
    return invoke<string>('ai_chat_completion', {
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      messages,
      temperature: settings.temperature
    });
  }
  const url = normalizeUrl(settings.baseUrl, 'chat/completions');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey.trim()) headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: settings.model.trim(),
      messages,
      temperature: settings.temperature
    })
  });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`模型接口返回错误 ${resp.status}: ${text.slice(0, 300)}`);
  }
  const parsed = JSON.parse(text) as { choices?: { message?: { content?: string } }[] };
  const content = parsed.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new Error('响应缺少 choices[0].message.content 字段');
  }
  return content;
}

type StreamChunkEvent =
  | { event: 'delta'; data: string }
  | { event: 'done' };

function extractSseDelta(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(':')) return null;
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload || payload === '[DONE]') return null;
  try {
    const parsed = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] };
    const delta = parsed.choices?.[0]?.delta?.content;
    return typeof delta === 'string' && delta.length > 0 ? delta : null;
  } catch {
    return null;
  }
}

export async function cancelAiStream(requestId: string): Promise<void> {
  if (!isTauri() || !requestId) return;
  try {
    await invoke<boolean>('cancel_ai_stream', { requestId });
  } catch {
    // Stream may already have completed
  }
}

export async function requestChatCompletionStream(
  settings: AiSettings,
  messages: ChatMessage[],
  onDelta: (chunk: string) => void,
  signal?: AbortSignal,
  requestId?: string
): Promise<string> {
  if (!settings.model.trim()) {
    throw new Error('请先在设置中填写模型名称');
  }
  if (isTauri()) {
    const channel = new Channel<StreamChunkEvent>();
    channel.onmessage = msg => {
      if (msg.event === 'delta' && !signal?.aborted) {
        onDelta(msg.data);
      }
    };
    return invoke<string>('ai_chat_completion_stream', {
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      messages,
      temperature: settings.temperature,
      requestId: requestId ?? null,
      onEvent: channel
    });
  }

  const url = normalizeUrl(settings.baseUrl, 'chat/completions');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey.trim()) headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: settings.model.trim(),
      messages,
      temperature: settings.temperature,
      stream: true
    })
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`模型接口返回错误 ${resp.status}: ${text.slice(0, 300)}`);
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json') || !resp.body) {
    const text = await resp.text();
    const parsed = JSON.parse(text) as { choices?: { message?: { content?: string } }[] };
    const content = parsed.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      throw new Error('响应缺少 choices[0].message.content 字段');
    }
    onDelta(content);
    return content;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';
  let sawSse = false;
  let rawFallback = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const text = decoder.decode(value, { stream: true });
    if (!sawSse && rawFallback.length < 131072) {
      rawFallback += text;
    }
    buffer += text;
    let newlineIdx = buffer.indexOf('\n');
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx);
      buffer = buffer.slice(newlineIdx + 1);
      if (line.trimStart().startsWith('data:')) sawSse = true;
      const delta = extractSseDelta(line);
      if (delta) {
        accumulated += delta;
        onDelta(delta);
      }
      newlineIdx = buffer.indexOf('\n');
    }
  }

  const tail = decoder.decode();
  if (tail) buffer += tail;
  if (buffer.trim()) {
    if (buffer.trimStart().startsWith('data:')) sawSse = true;
    const delta = extractSseDelta(buffer);
    if (delta) {
      accumulated += delta;
      onDelta(delta);
    }
  }

  if (!sawSse && !accumulated && rawFallback.trim()) {
    const parsed = JSON.parse(rawFallback) as { choices?: { message?: { content?: string } }[] };
    const content = parsed.choices?.[0]?.message?.content;
    if (typeof content === 'string') {
      accumulated = content;
      onDelta(content);
    }
  }

  return accumulated;
}
