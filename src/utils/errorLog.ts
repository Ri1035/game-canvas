export interface RuntimeErrorRecord {
  time: string;
  source: 'error' | 'rejection' | 'boundary';
  message: string;
}

const MAX_RECORDS = 30;
const records: RuntimeErrorRecord[] = [];
let installed = false;

function pushError(source: RuntimeErrorRecord['source'], message: string) {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  records.unshift({ time, source, message: message.slice(0, 600) });
  if (records.length > MAX_RECORDS) records.length = MAX_RECORDS;
}

export function installGlobalErrorCapture(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', e => {
    pushError('error', e.message || String(e.error ?? '未知运行时错误'));
  });
  window.addEventListener('unhandledrejection', e => {
    pushError('rejection', String(e.reason ?? '未处理的异步异常'));
  });
}

export function recordBoundaryError(err: unknown): void {
  pushError('boundary', err instanceof Error ? `${err.name}: ${err.message}` : String(err));
}

export function getRuntimeErrors(): RuntimeErrorRecord[] {
  return [...records];
}

export function clearRuntimeErrors(): void {
  records.length = 0;
}
