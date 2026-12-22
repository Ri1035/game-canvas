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
          patch: obj.patch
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
          patch: {
            create_nodes: obj.create_nodes,
            update_nodes: obj.update_nodes,
            delete_nodes: obj.delete_nodes,
            create_edges: obj.create_edges,
            delete_edges: obj.delete_edges,
            auto_layout: obj.auto_layout
          }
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
