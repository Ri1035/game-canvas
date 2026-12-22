# 节点地图-KOKA

面向独立游戏策划与编码协作的可视化节点设定桌面软件，采用 **Tauri v2（Rust）+ React 18 + TypeScript + `@xyflow/react` v12** 构建。

所有策划数据以透明本地文件夹存储，天然兼容 Git 版本管理与外部工具读写。

## 版本与仓库

- 当前版本：`v1.5`
- 版本规则：两段版本号，逢 10 进 1（`v1.0` → `v1.1` → … → `v1.9` → `v2.0`）
- 变更日志：[CHANGELOG.md](CHANGELOG.md)
- 开发路线图：[docs/PLAN.md](docs/PLAN.md)

## 核心功能

- **多画布目录树**：左侧管理多张独立画布（新建、双击重命名、删除、切换并自动居中视图）。
- **10 种预设节点与自由块混排**：支持 `FLOW / UI / MECH / CHAR / DATA / LORE / LVL / QST / VFX / NOTE` 10 类节点与 5 态开发徽章，节点内可自由混排 **Markdown 文本块**、**表格块**、**图片块**。
- **全局总表视图**：顶部一键切换「画布 / 总表」，支持按画布、类型、状态与关键词筛选，行内直改属性、多选批量改状态，并直达对应节点或表格编辑器。
- **跨画布代理 / 传送门节点**：可将任意节点发送到其他画布创建实时同步代理，双击代理即可跨画布跳转源节点。
- **宽屏表格编辑与 `@引用`**：节点内展示前 4 行摘要，双击弹出宽屏编辑器，支持从 **Excel / WPS / 飞书直接 `Ctrl+V` 粘贴**（保留空列）、列类型（文本/数字/标签）、列排序、关键词筛选及单元格 `@引用` 选择器（画布卡片内可点击跳转）。
- **图片专属规则**：支持剪贴板粘贴与本地上传，桌面端自动归档至 `assets/` 并通过 Tauri asset 协议加载（不将大图 base64 写入 `project.json`）；支持折叠、小/中/大尺寸切换；下方必带描述框（留空时占位显示原文件名），**图片本身与占位名均不随 Markdown 导出**。
- **高效画布交互**：
  - 拖线到空白处松手弹出快捷菜单速建节点并自动连线
  - 空白处 `Ctrl+V` 智能粘贴（图片 / TSV 表格 / 文本）
  - Dagre 一键自动整理分层布局（支持 `Ctrl+Z` 一步撤回）
  - 默认左右通用连接点 + 自定义具名输入/输出口 + 关联节点一键平滑飞跃聚焦
  - `Ctrl+K` 全局搜索节点/正文/表格并跨画布跳转，右下角小地图与语义缩放 LOD
- **Markdown 双向同步**：一键导出 `INDEX.md`（含 Mermaid 拓扑图）、分画布 `.md`（含 `<!-- node:ID -->` 锚点与上下游关系）和增量变更单 `CHANGES.md`；也支持通过「导入 MD」选择文件或粘贴文本反向同步回画布（保留原有坐标、端口与全部图片块，单步 `Ctrl+Z` 撤销）。
- **自定义节点模版沉淀**：任意节点可一键「存为模版」，跨项目持久化在左侧「我的自定义模版」栏并支持随时复用或删除。
- **内置智能助手与画布补丁引擎**：
  - 支持 **Ollama**、**LM Studio**、**OpenAI 兼容**、**DeepSeek** 预设，桌面端经由 Rust `reqwest` 转发避免 CORS；API Key 独立存于系统应用配置目录，绝不写入 `project.json`。
  - 标准化画布补丁协议（`create_nodes` / `update_nodes` / `delete_nodes` / `create_edges` / `delete_edges` / `auto_layout`），整批修改支持单步 `Ctrl+Z` 完全撤销。
  - 内置扩写选中节点、灵感批量建图、离线静态逻辑体检（点击跳转定位）、体检并修补、跨表数值验算，以及离线导出 `exports/TASK_PROMPT.md` 施工包；支持 **SSE 流式输出**与中途停止（桌面端经由 Tauri v2 `Channel` 转发）。
- **审阅、推演与实时体检**：
  - 多视角滤镜（全部 / 流程 / UI / 数值）与上下游影响链 **Trace** 高亮（快捷键 `T`）。
  - 悬浮钉选参考窗（Pin）与双画布对比分屏。
  - **流程步进推演模式（Walkthrough）**，沿连线分支模拟玩家动线并支持回退。
  - 底部状态栏实时结构体检（孤岛、死胡同 UI、断链、失效代理、重复短 ID），点击直接定位。
- **单步撤销、自动保存与双主题**：`Ctrl+Z` / `Ctrl+Y` 撤销重做，改动后 1.5s 节流自动保存（底部状态栏可一键开关并显示保存时间），默认暗黑工作台与一键浅色切换。

## 本地项目目录结构

```text
<你的游戏项目目录>/
├── project.json     # 画布、节点、连线与表格数据
├── assets/          # 粘贴或上传的本地参考图片
├── exports/         # 导出的 Markdown 规格包与增量变更单
└── .snapshots/      # 项目历史快照
```

## 快速启动

### 环境要求

- Node.js `18+`（npm）
- 仅运行浏览器预览无需 Rust；运行桌面端需安装 Rust（`stable-x86_64-pc-windows-msvc`）、VS C++ Build Tools 与系统 WebView2。

### 常用命令

```powershell
# 安装前端依赖
npm install

# 方式 A：启动 Tauri v2 桌面端开发模式（支持本地目录读写、assets 归档与记住上次目录）
npm run tauri:dev

# 方式 B：浏览器快速预览（使用 localStorage 兜底）
npm run dev

# 前端类型检查与构建
npm run build

# Rust 后端测试
cargo test --manifest-path src-tauri/Cargo.toml

# 打包桌面端安装包
npm run tauri:build
```

## 代码结构

```text
├── src-tauri/                       # Tauri v2 Rust 后端（目录记忆、原子读写、安全路径校验、asset 协议、快照）
├── src/
│   ├── adapters/fsAdapter.ts        # 桌面壳（Tauri v2）/ 浏览器预览双模式适配层
│   ├── types/schema.ts              # 节点、块、端口、连线与项目数据结构
│   ├── templates/starterTemplates.ts# 项目初始模版与节点快捷模版
│   ├── utils/markdownExporter.ts    # Markdown + Mermaid + CHANGES 导出器
│   ├── utils/markdownImporter.ts    # Markdown 反向解析与增量同步
│   ├── utils/autoLayout.ts          # 基于 @dagrejs/dagre 的自动分层排版
│   ├── utils/graphAnalysis.ts       # 多视角滤镜与上下游 BFS 影响链分析
│   ├── services/
│   │   ├── aiClient.ts              # OpenAI 兼容 / Ollama / LM Studio 客户端与独立配置
│   │   ├── canvasAgent.ts           # 画布补丁协议、静态体检与 TASK_PROMPT 导出
│   │   └── templateStore.ts         # 自定义节点模版构造（剥离图片块）
│   ├── store/useProjectStore.ts     # Zustand 状态与单步撤销历史栈
│   └── components/                  # 画布节点、宽屏表格弹窗、检查器、目录树、顶部工具栏
├── docs/PLAN.md                     # 产品规则与迭代路线图
└── CHANGELOG.md                     # 版本更新日志
```

## 换设备接手清单

- **仓库与分支**：`https://github.com/Ri1035/game-canvas.git`（分支 `main`，最新代码标签 `v1.5`）。
- **新设备准备**：
  1. 安装 Node.js `18+`；如需桌面端，再安装 Rust（`stable-x86_64-pc-windows-msvc`，确保 `%USERPROFILE%\.cargo\bin` 在 `PATH` 中）、VS C++ Build Tools（含 Windows SDK）及 WebView2 Runtime。
  2. 执行 `git clone https://github.com/Ri1035/game-canvas.git`、`cd game-canvas`、`npm install`。
  3. 冒烟检查：`npm run build` 与 `cargo test --manifest-path src-tauri/Cargo.toml`，确认通过后再运行 `npm run tauri:dev`（或仅前端预览 `npm run dev`）。
- **不会随 Git 同步、需单独迁移或重新配置的本地数据**：
  - 桌面端配置目录 `%APPDATA%\com.ri1035.koka.nodemap\`（由 `app_config_dir()` 管理）：`settings.json`（上次项目目录）、`ai_settings.json`（模型地址与 API Key）、`custom_templates.json`（跨项目自定义节点模版）。
  - 你的游戏设定项目目录：`project.json`、`assets/`、`exports/`、`.snapshots/`。
  - 浏览器预览模式（`npm run dev` / `npm run preview`）下的草稿与配置保存在当前浏览器站点的 `localStorage` 中。
  - 构建与依赖产物（`node_modules/`、`dist/`、`src-tauri/target/`、`src-tauri/gen/schemas/`）在新设备按需重新生成即可。

## 许可

本项目源码公开托管于 GitHub。
