export const AGENT_BRIDGE_PROTOCOL_MD = `# 节点地图-KOKA Agent 协作信箱协议 (.agent_bridge)

本项目启用本地目录信箱桥接（**免鉴权、零端口、仅本地文件协作**）。

## 目录结构
- \`state.json\`：当前打开画布的实时项目状态快照（软件自动更新，只读参考，已剥离图片 base64）。
- \`inbox/\`：将 JSON 指令文件写入此目录（如 \`001_add_shop.json\`），软件会在 ~1.2 秒内自动读取并热应用到画布。
- \`processed/\`：已执行的指令归档及 \`*.result.json\` 执行回执（含 \`ok\` / \`stats\` / \`skippedLocked\` / \`lintIssues\`）。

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
