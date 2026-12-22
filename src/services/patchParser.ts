export interface PatchBlockInput {
  kind: 'markdown' | 'table';
  title?: string;
  content?: string;
  columns?: string[];
  rows?: string[][];
}

export interface CreateNodePatch {
  tempId?: string;
  category?: string;
  title: string;
  shortId?: string;
  status?: string;
  position?: { x: number; y: number };
  blocks?: PatchBlockInput[];
  ports?: { side: 'in' | 'out'; label: string }[];
}

export interface UpdateNodePatch {
  target: string;
  title?: string;
  category?: string;
  status?: string;
  appendBlocks?: PatchBlockInput[];
  replaceMarkdown?: { title?: string; content: string };
  appendTableRows?: { tableTitle?: string; rows: string[][] };
}

export interface CreateEdgePatch {
  source: string;
  target: string;
  label?: string;
  templateId?: string;
}

export interface CanvasPatch {
  create_nodes?: CreateNodePatch[];
  update_nodes?: UpdateNodePatch[];
  delete_nodes?: string[];
  create_edges?: CreateEdgePatch[];
  delete_edges?: string[];
  auto_layout?: boolean | 'LR' | 'TB';
}

export interface AgentPatchEnvelope {
  reply: string;
  patch: CanvasPatch;
}

const MAX_PATCH_ITEMS = 200;
const MAX_TEXT_LEN = 200_000;
const MAX_SHORT_ID_LEN = 32;
const MAX_TABLE_ROWS = 2000;
const MAX_TABLE_COLS = 64;

type Loose = Record<string, unknown>;

const isObj = (v: unknown): v is Loose => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX_PATCH_ITEMS) : []);
const optStr = (v: unknown, max = MAX_TEXT_LEN): string | undefined => {
  if (typeof v === 'string') return v.slice(0, max);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v).slice(0, max);
  return undefined;
};
const cellStr = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
};
const toRows = (v: unknown): string[][] =>
  (Array.isArray(v) ? v.slice(0, MAX_TABLE_ROWS) : [])
    .map(r => (Array.isArray(r) ? r.slice(0, MAX_TABLE_COLS).map(cellStr) : [cellStr(r)]));

function sanitizeBlocks(v: unknown): PatchBlockInput[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: PatchBlockInput[] = [];
  asArray(v).forEach(b => {
    if (!isObj(b)) return;
    if (b.kind === 'markdown') {
      out.push({ kind: 'markdown', title: optStr(b.title, 200), content: optStr(b.content) ?? '' });
    } else if (b.kind === 'table' && Array.isArray(b.columns) && b.columns.length > 0) {
      out.push({
        kind: 'table',
        title: optStr(b.title, 200),
        columns: b.columns.slice(0, MAX_TABLE_COLS).map(cellStr),
        rows: toRows(b.rows)
      });
    }
  });
  return out;
}

function sanitizePosition(v: unknown): { x: number; y: number } | undefined {
  if (!isObj(v)) return undefined;
  const x = Number(v.x);
  const y = Number(v.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  const clamp = (n: number) => Math.max(-1e6, Math.min(1e6, n));
  return { x: clamp(x), y: clamp(y) };
}

/**
 * 对模型或外部 Agent 产出的补丁做类型与体量清洗：非数组字段忽略、坐标必须是有限数、
 * 文本与表格尺寸设上限，避免异常输入把画布渲染打崩。
 */
export function sanitizePatch(raw: unknown): CanvasPatch {
  if (!isObj(raw)) return {};
  const patch: CanvasPatch = {};

  const createNodes = asArray(raw.create_nodes).filter(isObj).map(n => {
    const ports = asArray(n.ports)
      .filter(isObj)
      .map(p => ({ side: p.side === 'in' ? ('in' as const) : ('out' as const), label: optStr(p.label, 80) ?? '' }));
    const shortId = optStr(n.shortId, MAX_SHORT_ID_LEN)?.trim();
    return {
      tempId: optStr(n.tempId, 80),
      category: optStr(n.category, 40),
      title: optStr(n.title, 200) ?? '',
      shortId: shortId || undefined,
      status: optStr(n.status, 40),
      position: sanitizePosition(n.position),
      blocks: sanitizeBlocks(n.blocks),
      ports: ports.length ? ports : undefined
    } satisfies CreateNodePatch;
  });
  if (createNodes.length) patch.create_nodes = createNodes;

  const updateNodes: UpdateNodePatch[] = [];
  asArray(raw.update_nodes).filter(isObj).forEach(u => {
    const target = optStr(u.target, 120);
    if (!target) return;
    const upd: UpdateNodePatch = { target };
    const title = optStr(u.title, 200);
    if (title !== undefined) upd.title = title;
    const category = optStr(u.category, 40);
    if (category !== undefined) upd.category = category;
    const status = optStr(u.status, 40);
    if (status !== undefined) upd.status = status;
    const appendBlocks = sanitizeBlocks(u.appendBlocks);
    if (appendBlocks?.length) upd.appendBlocks = appendBlocks;
    if (isObj(u.replaceMarkdown) && optStr(u.replaceMarkdown.content) !== undefined) {
      upd.replaceMarkdown = {
        title: optStr(u.replaceMarkdown.title, 200),
        content: optStr(u.replaceMarkdown.content) ?? ''
      };
    }
    if (isObj(u.appendTableRows)) {
      const rows = toRows(u.appendTableRows.rows);
      if (rows.length) upd.appendTableRows = { tableTitle: optStr(u.appendTableRows.tableTitle, 200), rows };
    }
    updateNodes.push(upd);
  });
  if (updateNodes.length) patch.update_nodes = updateNodes;

  const refList = (v: unknown) => asArray(v).map(x => optStr(x, 200)).filter((x): x is string => Boolean(x));
  const deleteNodes = refList(raw.delete_nodes);
  if (deleteNodes.length) patch.delete_nodes = deleteNodes;
  const deleteEdges = refList(raw.delete_edges);
  if (deleteEdges.length) patch.delete_edges = deleteEdges;

  const createEdges: CreateEdgePatch[] = [];
  asArray(raw.create_edges).filter(isObj).forEach(e => {
    const source = optStr(e.source, 120);
    const target = optStr(e.target, 120);
    if (!source || !target) return;
    createEdges.push({ source, target, label: optStr(e.label, 120), templateId: optStr(e.templateId, 40) });
  });
  if (createEdges.length) patch.create_edges = createEdges;

  if (raw.auto_layout === 'LR' || raw.auto_layout === 'TB' || raw.auto_layout === true) {
    patch.auto_layout = raw.auto_layout;
  }
  return patch;
}

export function extractJsonPatch(rawText: string): AgentPatchEnvelope {
  const stripped = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  const tryParse = (candidate: string): AgentPatchEnvelope | null => {
    try {
      const obj = JSON.parse(candidate) as Partial<AgentPatchEnvelope> & {
        create_nodes?: CreateNodePatch[];
        update_nodes?: UpdateNodePatch[];
        delete_nodes?: string[];
        create_edges?: CreateEdgePatch[];
        delete_edges?: string[];
        auto_layout?: boolean | 'LR' | 'TB';
      };
      if (!obj || typeof obj !== 'object') return null;
      if (obj.patch && typeof obj.patch === 'object') {
        return {
          reply: typeof obj.reply === 'string' && obj.reply.trim() ? obj.reply.trim() : '已应用画布修改。',
          patch: sanitizePatch(obj.patch)
        };
      }
      if (
        Array.isArray(obj.create_nodes) ||
        Array.isArray(obj.update_nodes) ||
        Array.isArray(obj.delete_nodes) ||
        Array.isArray(obj.create_edges) ||
        Array.isArray(obj.delete_edges) ||
        obj.auto_layout !== undefined
      ) {
        return {
          reply: typeof obj.reply === 'string' && obj.reply.trim() ? obj.reply.trim() : '已应用画布修改。',
          patch: sanitizePatch(obj)
        };
      }
      return {
        reply: typeof obj.reply === 'string' ? obj.reply.trim() : stripped,
        patch: {}
      };
    } catch {
      return null;
    }
  };

  // 1. Direct JSON parse
  const direct = tryParse(stripped);
  if (direct) return direct;

  // 2. Fenced JSON code blocks
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(stripped)) !== null) {
    const parsed = tryParse(match[1].trim());
    if (parsed) return parsed;
  }

  // 3. Balanced brace scan fallback
  const firstBrace = stripped.indexOf('{');
  if (firstBrace !== -1) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = firstBrace; i < stripped.length; i++) {
      const ch = stripped[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          const parsed = tryParse(stripped.slice(firstBrace, i + 1));
          if (parsed) return parsed;
          break;
        }
      }
    }
  }

  return { reply: stripped || '（模型未返回有效内容）', patch: {} };
}

export function hasPatchMutations(patch: CanvasPatch): boolean {
  return Boolean(
    (patch.create_nodes && patch.create_nodes.length > 0) ||
    (patch.update_nodes && patch.update_nodes.length > 0) ||
    (patch.delete_nodes && patch.delete_nodes.length > 0) ||
    (patch.create_edges && patch.create_edges.length > 0) ||
    (patch.delete_edges && patch.delete_edges.length > 0) ||
    Boolean(patch.auto_layout)
  );
}

export const AGENT_SYSTEM_PROMPT = `你是 节点地图-KOKA 游戏策划画布的内置协作助手。
请根据用户指令和当前画布上下文，**只输出一个合法的 JSON 对象**（不要添加多余前缀或解释文字），格式如下：
{
  "reply": "简短中文总结本次建议或修改要点",
  "patch": {
    "create_nodes": [
      {
        "tempId": "tmp_1",
        "category": "flow | ui | mechanic | character | data_table | lore | level | quest | vfx_audio | note",
        "title": "节点标题",
        "status": "draft",
        "blocks": [
          { "kind": "markdown", "title": "说明", "content": "..." },
          { "kind": "table", "title": "参数表", "columns": ["列名1", "列名2"], "rows": [["v1", "v2"]] }
        ]
      }
    ],
    "update_nodes": [
      {
        "target": "已有节点的 shortId 或 id",
        "title": "可选新标题",
        "appendBlocks": [],
        "replaceMarkdown": { "title": "可选", "content": "可选替换内容" },
        "appendTableRows": { "tableTitle": "可选表名", "rows": [["v1", "v2"]] }
      }
    ],
    "delete_nodes": [],
    "create_edges": [
      { "source": "shortId 或 tempId", "target": "shortId 或 tempId", "label": "连线标签", "templateId": "flow_jump | data_input | trigger_event | condition_branch | ui_action | ref_link" }
    ],
    "delete_edges": [],
    "auto_layout": "LR"
  }
}
规则：
1. 若只需要回答或数值验算报告且不改动已有节点，可将 patch 设为空对象 {}，在 reply 中给出清晰结论；也可新建一个 note 节点写入报告。
2. 禁止在 JSON 中包含任何图片 URL、base64 或占位文件名。
3. 同一批创建并用 create_edges 互连的节点请务必使用唯一的 tempId。
4. 标记为 locked=true 的节点为红线规格，禁止出现在 delete_nodes 或 update_nodes 中。`;
