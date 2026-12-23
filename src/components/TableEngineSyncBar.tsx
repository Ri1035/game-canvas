import React, { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Database,
  FilePlus2,
  FolderOpen,
  Link2Off,
  X
} from 'lucide-react';
import { fsAdapter } from '../adapters/fsAdapter';
import type { EngineJsonShape, TableColumnType, TableFileBinding } from '../types/schema';
import {
  computeTableSyncDiff,
  parseEngineFileToTable,
  serializeTableToEngineFile,
  type ImportedTableData,
  type TableSyncDiffSummary
} from '../utils/tableDataCodec';

interface TableEngineSyncBarProps {
  projectDir: string | null;
  tableTitle: string;
  columns: string[];
  columnTypes: TableColumnType[];
  rows: string[][];
  binding?: TableFileBinding;
  onChangeBinding: (next: TableFileBinding | undefined) => void;
  onApplyPulledTable: (imported: ImportedTableData, nextBinding: TableFileBinding) => void;
  onNotify: (msg: string, ms?: number) => void;
}

interface PendingSyncPreview {
  direction: 'pull' | 'push';
  binding: TableFileBinding;
  diff: TableSyncDiffSummary;
  targetFileExists: boolean;
  pulledData?: ImportedTableData;
  serializedContent?: string;
}

function formatShortTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export const TableEngineSyncBar: React.FC<TableEngineSyncBarProps> = ({
  projectDir,
  tableTitle,
  columns,
  columnTypes,
  rows,
  binding,
  onChangeBinding,
  onApplyPulledTable,
  onNotify
}) => {
  const [newPathOpen, setNewPathOpen] = useState(false);
  const [newPathDraft, setNewPathDraft] = useState(() => {
    const clean = (tableTitle || 'skills').trim().replace(/[\\/:*?"<>|\s]+/g, '_');
    return /\.(json|csv)$/i.test(clean) ? `data/${clean}` : `data/${clean}.json`;
  });
  const [preview, setPreview] = useState<PendingSyncPreview | null>(null);
  const [busy, setBusy] = useState(false);

  const handlePickExistingFile = async () => {
    setBusy(true);
    try {
      const picked = await fsAdapter.pickEngineTableFile(projectDir);
      if (!picked) return;
      const imported = parseEngineFileToTable(picked.content, picked.format, tableTitle);
      const nextBinding: TableFileBinding = {
        filePath: picked.bindingPath,
        format: picked.format,
        jsonShape: imported.jsonShape ?? 'array_of_objects'
      };
      const diff = computeTableSyncDiff({ columns, rows }, { columns: imported.columns, rows: imported.rows });
      if (diff.identical) {
        const synced = { ...nextBinding, lastSyncedAt: new Date().toISOString() };
        onChangeBinding(synced);
        onNotify(`已绑定 ${picked.bindingPath}（与当前表格内容一致）`, 3000);
      } else {
        setPreview({
          direction: 'pull',
          binding: nextBinding,
          diff,
          targetFileExists: true,
          pulledData: imported
        });
      }
    } catch (err) {
      onNotify(`绑定数据表失败：${err instanceof Error ? err.message : String(err)}`, 4000);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmNewRelativePath = () => {
    const clean = newPathDraft.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean || clean.includes('..')) {
      onNotify('请输入项目目录内的安全相对路径（如 data/skills.json，不能含 ..）', 3600);
      return;
    }
    const lower = clean.toLowerCase();
    if (!lower.endsWith('.json') && !lower.endsWith('.csv')) {
      onNotify('绑定路径必须以 .json 或 .csv 结尾', 3200);
      return;
    }
    if (fsAdapter.isDesktop() && !projectDir) {
      onNotify('请先在顶栏绑定本地项目目录，或使用「选择已有引擎文件」授权外部路径', 3800);
      return;
    }
    const format: 'json' | 'csv' = lower.endsWith('.csv') ? 'csv' : 'json';
    const nextBinding: TableFileBinding = {
      filePath: clean,
      format,
      jsonShape: 'array_of_objects'
    };
    onChangeBinding(nextBinding);
    setNewPathOpen(false);
    onNotify(`已绑定项目相对路径 ${clean}，可点击「写回引擎文件」生成或更新`, 3200);
  };

  const handlePreviewPull = async () => {
    if (!binding) return;
    setBusy(true);
    try {
      const raw = await fsAdapter.readEngineTableFile(projectDir, binding.filePath);
      const imported = parseEngineFileToTable(raw, binding.format, tableTitle);
      const nextBinding: TableFileBinding = {
        ...binding,
        jsonShape: imported.jsonShape ?? binding.jsonShape ?? 'array_of_objects'
      };
      const diff = computeTableSyncDiff({ columns, rows }, { columns: imported.columns, rows: imported.rows });
      if (diff.identical) {
        onChangeBinding({ ...nextBinding, lastSyncedAt: new Date().toISOString() });
        onNotify('当前表格与磁盘引擎文件完全一致，无需更新', 2600);
        return;
      }
      setPreview({
        direction: 'pull',
        binding: nextBinding,
        diff,
        targetFileExists: true,
        pulledData: imported
      });
    } catch (err) {
      onNotify(`读取引擎文件失败：${err instanceof Error ? err.message : String(err)}`, 4000);
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewPush = async () => {
    if (!binding) return;
    setBusy(true);
    try {
      const shape: EngineJsonShape = binding.jsonShape ?? 'array_of_objects';
      const serialized = serializeTableToEngineFile({ columns, rows, columnTypes }, binding.format, shape);
      let diskTable: { columns: string[]; rows: string[][] } = { columns: [], rows: [] };
      let targetFileExists = false;
      try {
        const existingRaw = await fsAdapter.readEngineTableFile(projectDir, binding.filePath);
        const parsedDisk = parseEngineFileToTable(existingRaw, binding.format, tableTitle);
        diskTable = { columns: parsedDisk.columns, rows: parsedDisk.rows };
        targetFileExists = true;
      } catch {
        targetFileExists = false;
      }

      const diff = computeTableSyncDiff(diskTable, { columns, rows });
      if (targetFileExists && diff.identical) {
        onChangeBinding({ ...binding, lastSyncedAt: new Date().toISOString() });
        onNotify('磁盘引擎文件已是最新内容，无需重复写入', 2600);
        return;
      }

      setPreview({
        direction: 'push',
        binding,
        diff,
        targetFileExists,
        serializedContent: serialized
      });
    } catch (err) {
      onNotify(`准备写回失败：${err instanceof Error ? err.message : String(err)}`, 4000);
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteSync = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const nowIso = new Date().toISOString();
      if (preview.direction === 'pull' && preview.pulledData) {
        const synced: TableFileBinding = { ...preview.binding, lastSyncedAt: nowIso };
        onApplyPulledTable(preview.pulledData, synced);
        onNotify(
          `已从 ${synced.filePath} 同步（${preview.pulledData.rows.length} 行 × ${preview.pulledData.columns.length} 列）`,
          3200
        );
      } else if (preview.direction === 'push' && preview.serializedContent !== undefined) {
        const writtenPath = await fsAdapter.writeEngineTableFile(
          projectDir,
          preview.binding.filePath,
          preview.serializedContent
        );
        const synced: TableFileBinding = { ...preview.binding, lastSyncedAt: nowIso };
        onChangeBinding(synced);
        onNotify(
          preview.targetFileExists
            ? `已写回 ${writtenPath}（原文件已备份为 .bak）`
            : `已新建并写入引擎数据表 ${writtenPath}`,
          3400
        );
      }
      setPreview(null);
    } catch (err) {
      onNotify(`同步执行失败：${err instanceof Error ? err.message : String(err)}`, 4200);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        data-testid="engine-sync-bar"
        className="px-5 py-1.5 bg-cyan-500/[0.06] dark:bg-cyan-500/[0.08] border-b border-cyan-500/20 flex items-center justify-between gap-2 flex-wrap text-xs shrink-0"
      >
        {binding ? (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <Database className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                引擎表绑定：
              </span>
              <code className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 font-mono text-[11px] truncate max-w-[320px]">
                {binding.filePath}
              </code>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                {binding.format === 'csv'
                  ? 'CSV'
                  : binding.jsonShape === 'key_value_object'
                    ? 'JSON 键值字典'
                    : 'JSON 对象数组'}
              </span>
              {binding.lastSyncedAt && (
                <span className="text-[10px] text-slate-400 shrink-0">
                  上次同步 {formatShortTime(binding.lastSyncedAt)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {binding.format === 'json' && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeBinding({
                      ...binding,
                      jsonShape:
                        binding.jsonShape === 'key_value_object' ? 'array_of_objects' : 'key_value_object'
                    })
                  }
                  className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 text-[10px] text-slate-500 dark:text-slate-300"
                  title="切换写回 JSON 时的顶层结构形态（对象数组 [{...}] 或键值字典 {...}）"
                >
                  切换形态
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={handlePreviewPull}
                className="px-2.5 py-1 rounded-md bg-cyan-600/15 hover:bg-cyan-600/25 text-cyan-700 dark:text-cyan-300 font-medium flex items-center gap-1 disabled:opacity-40"
                title="读取磁盘引擎文件并在更新前预览行/字段级差异"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>从文件拉取</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handlePreviewPush}
                className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1 disabled:opacity-40"
                title="对比差异后将当前表格写回引擎 JSON/CSV 文件（自动留存 .bak 备份）"
              >
                <ArrowUpFromLine className="w-3.5 h-3.5" />
                <span>写回引擎文件</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onChangeBinding(undefined);
                  onNotify('已解除引擎数据表绑定（磁盘原文件未改动）', 2400);
                }}
                className="p-1 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-400"
                title="解除文件绑定"
              >
                <Link2Off className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Database className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
              <span>可将此数值表与游戏工程 JSON / CSV 文件绑定，支持双向差异预览与一键同步</span>
            </div>
            <div className="flex items-center gap-1.5">
              {newPathOpen ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    data-ignore-tsv-paste="true"
                    value={newPathDraft}
                    onChange={e => setNewPathDraft(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmNewRelativePath();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setNewPathOpen(false);
                      }
                    }}
                    placeholder="如 data/skills.json"
                    aria-label="项目内数据表相对路径"
                    className="w-44 px-2 py-0.5 rounded text-xs font-mono bg-white dark:bg-[#161b22] border border-cyan-500/50 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmNewRelativePath}
                    className="px-2 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-medium"
                  >
                    确认绑定
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewPathOpen(false)}
                    className="p-0.5 text-slate-400 hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePickExistingFile}
                    className="px-2.5 py-1 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-700 dark:text-cyan-300 text-[11px] font-medium flex items-center gap-1"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>选择已有引擎文件</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewPathOpen(true)}
                    className="px-2.5 py-1 rounded-md border border-cyan-500/35 hover:bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 text-[11px] flex items-center gap-1"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>绑定项目内路径</span>
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* Diff Preview Confirmation Dialog */}
      {preview && (
        <div
          data-testid="engine-diff-modal"
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreview(null)}
        >
          <div
            className="w-full max-w-xl rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {preview.direction === 'pull' ? (
                  <ArrowDownToLine className="w-4 h-4 text-cyan-500" />
                ) : (
                  <ArrowUpFromLine className="w-4 h-4 text-emerald-500" />
                )}
                <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {preview.direction === 'pull'
                    ? '从引擎数据表拉取并更新画布表格'
                    : preview.targetFileExists
                      ? '将画布表格写回覆盖引擎文件'
                      : '新建并写入引擎数据表文件'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="p-1 text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800">
                <code className="font-mono text-cyan-600 dark:text-cyan-300 break-all">
                  {preview.binding.filePath}
                </code>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {preview.diff.keyBased ? '按第 1 列主键对齐' : '按行号顺序对比'}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap text-[11px]">
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-medium">
                  + 新增行 {preview.diff.addedRows.length}
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 font-medium">
                  ~ 修改行 {preview.diff.modifiedRows.length}
                </span>
                <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 font-medium">
                  - 删除行 {preview.diff.removedRows.length}
                </span>
                {(preview.diff.addedColumns.length > 0 || preview.diff.removedColumns.length > 0) && (
                  <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium">
                    列变化 +{preview.diff.addedColumns.length} / -{preview.diff.removedColumns.length}
                  </span>
                )}
              </div>

              {(preview.diff.addedColumns.length > 0 || preview.diff.removedColumns.length > 0) && (
                <div className="text-[11px] space-y-1 p-2.5 rounded-lg bg-indigo-500/[0.06] border border-indigo-500/20">
                  {preview.diff.addedColumns.length > 0 && (
                    <div className="text-emerald-600 dark:text-emerald-300">
                      新增列：{preview.diff.addedColumns.join('、')}
                    </div>
                  )}
                  {preview.diff.removedColumns.length > 0 && (
                    <div className="text-rose-500 dark:text-rose-300">
                      移除列：{preview.diff.removedColumns.join('、')}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5 max-h-60 overflow-y-auto font-mono text-[11px]">
                {preview.diff.modifiedRows.slice(0, 20).map(item => (
                  <div
                    key={`mod_${item.key}`}
                    className="p-2 rounded bg-amber-500/[0.07] border border-amber-500/25 space-y-0.5"
                  >
                    <div className="font-semibold text-amber-600 dark:text-amber-300">[修改] {item.key}</div>
                    {item.changes.map(ch => (
                      <div key={ch.column} className="pl-2 text-slate-600 dark:text-slate-300 break-all">
                        {ch.column}: <span className="line-through text-rose-400">{ch.before || '∅'}</span>{' '}
                        → <span className="text-emerald-500 font-semibold">{ch.after || '∅'}</span>
                      </div>
                    ))}
                  </div>
                ))}
                {preview.diff.addedRows.slice(0, 15).map(item => (
                  <div
                    key={`add_${item.key}`}
                    className="p-2 rounded bg-emerald-500/[0.07] border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 break-all"
                  >
                    [新增] {item.key} — {item.preview}
                  </div>
                ))}
                {preview.diff.removedRows.slice(0, 15).map(item => (
                  <div
                    key={`rem_${item.key}`}
                    className="p-2 rounded bg-rose-500/[0.07] border border-rose-500/25 text-rose-600 dark:text-rose-300 break-all"
                  >
                    [移除] {item.key} — {item.preview}
                  </div>
                ))}
              </div>

              {preview.direction === 'push' && preview.targetFileExists && (
                <div className="text-[11px] text-slate-400">
                  安全保护：写回前会自动把磁盘上一版备份为同名 <code className="font-mono">.bak</code> 文件。
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1117] flex items-center justify-end gap-2">
              {preview.direction === 'pull' && !binding && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeBinding(preview.binding);
                    setPreview(null);
                    onNotify(`已仅绑定路径 ${preview.binding.filePath}（保留当前画布内容，可随时点写回）`, 3200);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-300"
                >
                  仅绑定不覆盖当前表
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-300"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleExecuteSync}
                className={`px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold ${
                  preview.direction === 'pull'
                    ? 'bg-cyan-600 hover:bg-cyan-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {preview.direction === 'pull' ? '确认拉取到表格' : '确认写回引擎文件'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
