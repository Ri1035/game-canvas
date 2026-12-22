export const AGENT_BRIDGE_PROTOCOL_MD = `# 节点地图-KOKA Agent 协作信箱协议 (.agent_bridge)

本项目启用本地目录信箱桥接（**免鉴权、零端口、仅本地文件协作**）。

## 目录结构
- \`state.json\`：当前打开画布的实时项目状态快照（软件自动更新，只读参考，已剥离图片 base64）。
- \`inbox/\`：将 JSON 指令文件写入此目录（如 \`001_add_shop.json\`），软件会在 ~1.2 秒内自动读取并热应用到画布。
- \`processed/\`：已执行的指令归档及 \`<时间戳>__<同名>.result.json\` 执行回执（含 \`ok\` / \`stats\` / \`skippedLocked\` / \`lintCount\`）。

## 支持的指令格式

### 1. 应用画布补丁（推荐）
\`\`\`json
{
  "patch": {
    "create_nodes": [
      {
        "tempId": "tmp_shop",
        "category": "ui",
        "title": "商店界面",
        "status": "draft",
        "blocks": [
          { "kind": "markdown", "title": "职责", "content": "购买道具与刷新" }
        ]
      }
    ],
    "update_nodes": [
      { "target": "MECH-04", "status": "finalized" }
    ],
    "delete_nodes": [],
    "create_edges": [
      { "source": "UI-01", "target": "tmp_shop", "label": "打开商店", "templateId": "ui_action" }
    ],
    "delete_edges": [],
    "auto_layout": "LR"
  }
}
\`\`\`
也可直接省略外层 \`"patch"\`，仅输出 \`{ "create_nodes": [...], ... }\`。

## 安全护栏
- 每次应用外部 Agent 指令前，软件会自动创建 \`.snapshots/agent_before_*.json\` 安全快照。
- 整批补丁均支持在界面中按单次 \`Ctrl+Z\` 完整撤销。
- 标记为 \`locked: true\` 的红线规格节点默认受保护，禁止被补丁改写或删除（回执中 \`skippedLocked\` 会记录跳过数量）。
`;

export function buildAgentConnectPrompt(projectDir: string | null): string {
  const cleanDir = projectDir?.trim().replace(/[\\/]+$/, '');
  const bridgeDir = cleanDir ? `${cleanDir}\\.agent_bridge` : '<你的项目目录>\\.agent_bridge';
  const projectHint = cleanDir
    ? `当前绑定的项目目录：${cleanDir}`
    : '（使用前请先在软件顶栏「目录」绑定项目文件夹，并将下方 <你的项目目录> 替换为真实路径）';

  return [
    '请通过「节点地图-KOKA」的本地目录信箱（免鉴权、零端口）连接当前游戏设定项目：',
    projectHint,
    `信箱目录：${bridgeDir}`,
    '',
    '连接步骤：',
    `1. 读取 ${bridgeDir}\\PROTOCOL.md 与 ${bridgeDir}\\state.json（软件实时同步，已剥离图片）。`,
    `2. 首次回复先简要汇报项目名称、画布数量、节点总数与红线锁定（locked）节点数，确认已连接并待命。`,
    '',
    '后续修改画布规则：',
    `- 通过写入 UTF-8 JSON 到 ${bridgeDir}\\inbox\\001_任务名.json 下发补丁（支持 create_nodes / update_nodes / delete_nodes / create_edges / delete_edges / auto_layout，外层可带 "reply" 和 "patch"）。`,
    `- 写入后等待约 2 秒（含写入稳定窗口），在 ${bridgeDir}\\processed\\ 下读取最新匹配的 *__<同名>.result.json 查看 ok、stats、skippedLocked 与 lintCount。`,
    '- 软件打开期间不要直接改写 project.json，全部经由 inbox/ 投递，以便自动创建 .snapshots/agent_before_*.json 快照并支持单步 Ctrl+Z 撤回。',
    '- 标记为 locked: true 的红线节点受保护，不要尝试覆盖或删除（补丁会自动跳过）。'
  ].join('\n');
}
