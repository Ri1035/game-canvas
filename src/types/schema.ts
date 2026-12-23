import type { Node, Edge } from '@xyflow/react';

export const APP_VERSION = 'v3.0';
export const SCHEMA_VERSION = '3.0';

export type NodeCategory =
  | 'flow'
  | 'ui'
  | 'mechanic'
  | 'character'
  | 'data_table'
  | 'lore'
  | 'level'
  | 'quest'
  | 'vfx_audio'
  | 'note';

export type DevStatus =
  | 'draft'
  | 'finalized'
  | 'in_progress'
  | 'done'
  | 'rework';

export type ImagePreviewSize = 'sm' | 'md' | 'lg';

export interface NodeTypeMeta {
  type: NodeCategory;
  label: string;
  prefix: string;
  color: string;
  badgeBg: string;
}

export const NODE_TYPE_META: Record<NodeCategory, NodeTypeMeta> = {
  flow: { type: 'flow', label: '游戏流程 / 状态机', prefix: 'FLOW', color: '#6366f1', badgeBg: 'rgba(99,102,241,0.18)' },
  ui: { type: 'ui', label: 'UI 界面 / 弹窗', prefix: 'UI', color: '#f97316', badgeBg: 'rgba(249,115,22,0.18)' },
  mechanic: { type: 'mechanic', label: '玩法与机制', prefix: 'MECH', color: '#10b981', badgeBg: 'rgba(16,185,129,0.18)' },
  character: { type: 'character', label: '角色 / NPC / 敌人', prefix: 'CHAR', color: '#ec4899', badgeBg: 'rgba(236,72,153,0.18)' },
  data_table: { type: 'data_table', label: '数值 / 道具 / 技能表', prefix: 'DATA', color: '#06b6d4', badgeBg: 'rgba(6,182,212,0.18)' },
  lore: { type: 'lore', label: '核心设定 / 世界观', prefix: 'LORE', color: '#a855f7', badgeBg: 'rgba(168,85,247,0.18)' },
  level: { type: 'level', label: '场景 / 关卡 / 地图', prefix: 'LVL', color: '#84cc16', badgeBg: 'rgba(132,204,22,0.18)' },
  quest: { type: 'quest', label: '剧情 / 任务 / 对话', prefix: 'QST', color: '#eab308', badgeBg: 'rgba(234,179,8,0.18)' },
  vfx_audio: { type: 'vfx_audio', label: '视听与反馈', prefix: 'VFX', color: '#14b8a6', badgeBg: 'rgba(20,184,166,0.18)' },
  note: { type: 'note', label: '批注 / 待办便利贴', prefix: 'NOTE', color: '#64748b', badgeBg: 'rgba(100,116,139,0.2)' }
};

export const DEV_STATUS_META: Record<DevStatus, { label: string; color: string; bg: string }> = {
  draft: { label: '💡 草稿', color: '#94a3b8', bg: 'rgba(148,163,184,0.16)' },
  finalized: { label: '📐 已定稿', color: '#38bdf8', bg: 'rgba(56,189,248,0.16)' },
  in_progress: { label: '🤖 开发中', color: '#f59e0b', bg: 'rgba(245,158,11,0.16)' },
  done: { label: '✅ 已实现', color: '#10b981', bg: 'rgba(16,185,129,0.16)' },
  rework: { label: '🔧 待返工', color: '#ef4444', bg: 'rgba(239,68,68,0.16)' }
};

export interface EdgeTemplate {
  id: string;
  label: string;
  dashed?: boolean;
  color: string;
}

export const EDGE_TEMPLATES: EdgeTemplate[] = [
  { id: 'flow_jump', label: '流程跳转', dashed: false, color: '#818cf8' },
  { id: 'data_input', label: '数据输入', dashed: true, color: '#22d3ee' },
  { id: 'trigger_event', label: '触发事件', dashed: false, color: '#c084fc' },
  { id: 'condition_branch', label: '条件分支', dashed: true, color: '#fbbf24' },
  { id: 'ui_action', label: 'UI 交互跳转', dashed: false, color: '#fb923c' },
  { id: 'ref_link', label: '引用依赖', dashed: true, color: '#94a3b8' }
];

export interface MarkdownBlock {
  id: string;
  kind: 'markdown';
  title?: string;
  content: string;
}

export type TableColumnType = 'text' | 'number' | 'tag';
export type EngineJsonShape = 'array_of_objects' | 'key_value_object';

export interface TableFileBinding {
  /** 项目内相对路径（如 data/skills.json）或已授权的引擎数据表路径 */
  filePath: string;
  format: 'json' | 'csv';
  jsonShape?: EngineJsonShape;
  lastSyncedAt?: string;
}

export interface PickedEngineTableFile {
  bindingPath: string;
  displayPath: string;
  format: 'json' | 'csv';
  content: string;
}

export interface TableBlock {
  id: string;
  kind: 'table';
  title: string;
  columns: string[];
  columnTypes?: TableColumnType[];
  rows: string[][];
  fileBinding?: TableFileBinding;
}

export interface ImageBlock {
  id: string;
  kind: 'image';
  filename: string;
  /** Runtime preview URL (asset:// via convertFileSrc on desktop or data URL fallback) */
  src: string;
  /** Relative path under project directory, e.g. assets/ref.png */
  assetPath?: string;
  /** Optional user description; blank displays filename as placeholder; excluded from Markdown export */
  description: string;
  collapsed?: boolean;
  previewSize?: ImagePreviewSize;
}

export type ContentBlock = MarkdownBlock | TableBlock | ImageBlock;

export interface CustomPort {
  id: string;
  side: 'in' | 'out';
  label: string;
}

export interface PortalTargetRef {
  canvasId: string;
  nodeId: string;
}

export interface GameNodeData extends Record<string, unknown> {
  shortId: string;
  title: string;
  category: NodeCategory;
  status: DevStatus;
  blocks: ContentBlock[];
  ports: CustomPort[];
  portalTarget?: PortalTargetRef;
  /** Marks a red-line / immutable spec node guarded against accidental deletion or patch overwrite. */
  locked?: boolean;
  /** Marks a canvas visual group container (React Flow v12 sub-flow parent). */
  isGroup?: boolean;
  /** Accent hex color for a group container. */
  groupColor?: string;
  updatedAt: string;
}

export type GameNode = Node<GameNodeData, 'gameNode' | 'groupNode'>;

export interface GameEdgeData extends Record<string, unknown> {
  templateId?: string;
  dashed?: boolean;
  color?: string;
}

export type GameEdge = Edge<GameEdgeData>;

export interface CanvasPage {
  id: string;
  name: string;
  nodes: GameNode[];
  edges: GameEdge[];
}

export interface ExportSnapshotEntry {
  shortId: string;
  title: string;
  canvasName: string;
  hash: string;
}

export interface SnapshotMeta {
  fileName: string;
  label: string;
  createdAtMs: number;
  sizeBytes: number;
}

export interface CustomNodeTemplate {
  id: string;
  name: string;
  category: NodeCategory;
  title: string;
  blocks: ContentBlock[];
  ports: { side: 'in' | 'out'; label: string }[];
  createdAt: string;
}

export interface ImportedMarkdownFile {
  fileName: string;
  content: string;
}

export interface RecentProjectItem {
  path: string;
  name: string;
  openedAtMs: number;
}

export interface ProjectData {
  version: string;
  name: string;
  updatedAt: string;
  activeCanvasId: string;
  canvases: CanvasPage[];
  lastExportSnapshot?: Record<string, ExportSnapshotEntry>;
}
