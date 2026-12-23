<div align="center">

<img src="./public/app-icon.svg" alt="节点地图-KOKA 图标" width="96" height="96" />

# 节点地图-KOKA

**面向独立游戏策划与编码协作的可视化节点设定桌面软件**

透明本地文件夹存储 · Markdown 双向同步 · 内置 SSE 流式智能助手 · 天然兼容 Git

<p>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/版本-v3.0-6366f1?style=flat-square" alt="版本 v3.0" /></a>
  <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-2021-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 18" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6" />
  <img src="https://img.shields.io/badge/Platform-Windows-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows" />
</p>

[快速启动](#快速启动) · [核心功能](#核心功能) · [架构概览](#架构概览) · [快捷键](#快捷键) · [更新日志](CHANGELOG.md) · [路线图](docs/PLAN.md)

</div>

---

## 界面预览

![节点画布与上下游影响链 Trace 视图](./docs/assets/preview-canvas.png)

<p align="center"><sub>主画布工作台（暗黑模式）：10 类节点混排、具名端口、上下游影响链 Trace 高亮与实时结构体检</sub></p>

![全局总表视图](./docs/assets/preview-table.png)

<p align="center"><sub>全局总表视图：跨画布筛选、行内编辑、批量改状态与一键定位</sub></p>

---

## 核心功能

| 模块 | 亮点能力 |
| --- | --- |
| **多画布、分组与多选编排** | 左侧目录树管理多张独立画布与多项目最近工作区快切；支持原生画布分组框（Sub-Flows）、框选多节点 **6 向对齐 / 2 向等距分布**、`Ctrl+C`/`Ctrl+V`/`Ctrl+D` 跨画布整组复制粘贴与 Dagre 一键分层自动布局（全部单步 `Ctrl+Z` 撤回） |
| **10 类节点与所见即所得写作** | 内置 `FLOW / UI / MECH / CHAR / DATA / LORE / LVL / QST / VFX / NOTE` 10 类节点与 5 态开发徽章；自由混排 **Tiptap 所见即所得 Markdown**（选中悬浮气泡栏、`/` 斜杠菜单、复选框直勾与可拉宽写作抽屉）、**表格**、**图片** |
| **引擎数据表双向同步与 `@引用`** | 支持侧栏轻编辑与宽屏大表、**Excel / WPS / 飞书 `Ctrl+V` 粘贴**、**游戏引擎 `.json`（对象数组 / 键值字典）与 `.csv` 文件绑定及字段级 Diff 双向同步**、列类型、排序筛选与 `@ID` / `@ID:ROW` 可点击跨画布跳转胶囊 |
| **全局总表与代理节点** | 顶部一键切换「画布 / 总表」，多条件筛选（含**「仅红线」**）、列头排序、行内直改属性与锁定、多选批量改状态；可将任意节点「发送到其他画布」创建实时同步代理（虚线镜像，双击回源，导出为 `PortalTo` 指针） |
| **图片本地归档规则** | 支持剪贴板粘贴与本地上传，桌面端自动落盘至 `assets/` 并经 Tauri asset 协议加载（不向 `project.json` 塞入 base64）；支持折叠与小/中/大尺寸切换；**图片本身及占位名均不随 Markdown 导出** |
| **Markdown 双向同步** | 一键导出 `INDEX.md`（含 Mermaid 拓扑图）、分画布 `.md`（含 `<!-- node:ID -->` 锚点）与增量变更单 `CHANGES.md`；支持「导入 MD」锚点增量同步，未检测到锚点时自动按 `##` 二级标题拆卡导入（自动识别类型、状态与**红线规格锁**） |
| **审阅与流程推演** | 多视角滤镜（全部 / 流程 / UI / 数值）、上下游影响链 **Trace**（快捷键 `T`）、悬浮钉选参考窗（Pin）、双画布对照分屏、**流程步进推演（Walkthrough）**，以及底部状态栏实时结构体检 |
| **内置流式智能助手** | 预设 **Ollama**、**LM Studio**、**OpenAI 兼容**、**DeepSeek**，桌面端经 Rust `reqwest` + Tauri v2 `Channel` 转发（支持 **SSE 流式输出**、后端即时停止）；补丁引擎保护红线锁定节点，整批修改单步 `Ctrl+Z` 撤销；导出 `TASK_PROMPT.md` 自动展开代理源与 `@引用` 表 |
| **自动保存与模版沉淀** | 改动 1.5 秒节流自动保存（状态栏可随时开关并显示保存时间）；任意节点可「存为模版」，跨项目持久化至「我的自定义模版」栏；默认暗黑工作台并支持浅色切换 |

---

## 架构概览

```mermaid
flowchart LR
    UI["React 18 + TypeScript + @xyflow/react"] --> Store["Zustand 状态与单步撤销栈"]
    Store --> Adapter["fsAdapter.ts 双模式适配层"]
    Adapter -->|"桌面模式"| Tauri["Tauri v2 Rust 后端 (fs_ops / ai_proxy / lib)"]
    Adapter -->|"浏览器预览"| LocalStorage["localStorage 兜底"]
    Tauri --> ProjectDir["透明本地项目目录 (project.json / assets / exports / .snapshots)"]
    Tauri --> AppConfig["独立应用配置 (settings / ai_settings / custom_templates)"]
    Tauri -->|"reqwest 单例池 + Channel SSE"| LLM["Ollama / LM Studio / OpenAI 兼容 / DeepSeek"]
```

- **安全隔离**：API Key 仅保存在系统应用配置目录的 `ai_settings.json` 中，绝不写入 `project.json` 或 Git 仓库。
- **双模式运行**：无 Rust 环境也能通过 `npm run dev` 在浏览器中完整预览核心画布交互。

---

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl+K` | 全局命令面板与跨画布搜索（支持 `>` 前缀快速筛 25+ 快捷命令与节点跳转） |
| `Ctrl+S` | 立即保存项目 |
| `Ctrl+Z` / `Ctrl+Y` | 撤销 / 重做（批量补丁、多选对齐分布、复制粘贴、自动布局、导入均为单步原子撤销） |
| `Ctrl+A`（画布焦点） | 全选当前画布节点以进行多选对齐、等距分布或批量改状态 |
| `Ctrl+C` / `Ctrl+V` | 复制选中节点或整组（含成员与内部连线），支持同画布阶梯粘贴、跨画布粘贴及外部图片/TSV/文本智能粘贴 |
| `Ctrl+D` | 原地创建选中节点或整组副本（自动分配不冲突短 ID） |
| `Shift+左键拖拽` | 框选多个画布节点（也可点击画布右上切换「框选模式」直接左键框选） |
| `T` | 对选中节点开启 / 清除上下游影响链 **Trace** 高亮 |
| `Esc` | 清除弹窗 / 取消多选 / 退出当前临时态 |

---

## 本地项目目录结构

```text
<你的游戏项目目录>/
├── project.json     # 画布、节点、连线与表格结构数据（不含大图 base64 与 API Key）
├── assets/          # 粘贴或上传的本地参考图片
├── exports/         # 导出的 INDEX.md、分画布 .md、CHANGES.md 与 TASK_PROMPT.md
└── .snapshots/      # 项目历史快照
```

---

## 快速启动

### 环境要求

- Node.js `18+`（npm）
- 浏览器预览模式无需 Rust
- 桌面端开发与打包需安装：Rust（`stable-x86_64-pc-windows-msvc`，确保 `%USERPROFILE%\.cargo\bin` 在 `PATH` 中）、VS C++ Build Tools（含 Windows SDK）及 WebView2 Runtime

### 常用命令

```powershell
# 1. 克隆并安装依赖
git clone https://github.com/Ri1035/game-canvas.git
cd game-canvas
npm install

# 2. 启动 Tauri v2 桌面端开发模式（完整本地目录读写、assets 归档与 Rust SSE 代理）
npm run tauri:dev

# 3. 或仅启动浏览器预览模式（localStorage 兜底）
npm run dev

# 4. 测试与构建检查
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml

# 5. 打包桌面端安装包（可选）
npm run tauri:build
```

<details>
<summary><b>换设备接手清单（点击展开）</b></summary>

- **仓库基线**：`https://github.com/Ri1035/game-canvas.git`（分支 `main`，当前版本 `v3.0`）。
- **不会随 Git 同步、需单独迁移或重配的本地数据**：
  - 桌面端配置目录 `%APPDATA%\com.ri1035.koka.nodemap\`（`app_config_dir()`）：`settings.json`（上次项目目录）、`ai_settings.json`（模型地址与 API Key）、`custom_templates.json`（跨项目自定义节点模版）。
  - 你的游戏设定项目目录：`project.json`、`assets/`、`exports/`、`.snapshots/`。
  - 浏览器预览模式的数据保存在当前站点 `localStorage` 中。
- **新设备重新生成的目录**：`node_modules/`、`dist/`、`src-tauri/target/`、`src-tauri/gen/schemas/`。

</details>

---

## 代码结构

```text
├── src-tauri/src/                     # Tauri v2 Rust 后端（lib.rs 注册 / fs_ops.rs 安全 IO / ai_proxy.rs SSE 代理）
├── scripts/clean-dist.mjs             # 递归清理 dist/（规避 Node 24 Windows 中文路径 rmSync 静默跳过）
├── src/
│   ├── adapters/fsAdapter.ts          # 桌面壳（Tauri v2）/ 浏览器预览双模式适配层
│   ├── hooks/
│   │   ├── useAutoSave.ts             # 节流自动保存与退出落盘 Hook
│   │   ├── useProjectIO.ts            # 多项目目录读写、工作区快切、导入导出与快照 Hook
│   │   ├── useCommandPaletteActions.ts# Ctrl+K 全局命令面板动作组装 Hook
│   │   ├── useCanvasPaste.ts          # 画布智能粘贴 Hook（整组节点/图片/TSV/文本仲裁）
│   │   └── useCanvasShortcuts.ts      # 全局快捷键 Hook（含弹窗防冲突守卫）
│   ├── types/schema.ts                # 节点、内容块、引擎表绑定、端口、连线与项目数据结构
│   ├── templates/starterTemplates.ts  # 初始项目骨架与节点快捷模版
│   ├── store/useProjectStore.ts       # Zustand 状态与单步撤销历史栈
│   ├── services/
│   │   ├── aiClient.ts                # OpenAI 兼容 / Ollama / LM Studio 客户端与流式接口
│   │   ├── patchParser.ts             # 画布补丁协议、入口体量清洗与系统提示词
│   │   ├── projectLinter.ts           # 静态体检（含行级 @引用校验）、上下文序列化与施工包导出
│   │   ├── canvasAgent.ts             # 节点避让落点与单事务补丁应用器（含红线跳过统计）
│   │   └── templateStore.ts           # 自定义节点模版构造（自动剥离图片块）
│   ├── utils/
│   │   ├── multiSelectUtils.ts        # 多选 6 向对齐、2 向等距分布与整组跨画布复制粘贴
│   │   ├── tableDataCodec.ts          # 引擎 JSON（对象数组/键值字典）与 CSV 无损编解码及 Diff
│   │   ├── groupUtils.ts              # 画布分组框拓扑排序与绝对/相对坐标无损换算
│   │   ├── markdownExporter.ts        # Markdown + Mermaid + CHANGES 导出器
│   │   ├── markdownImporter.ts        # Markdown 反向解析与增量同步
│   │   ├── autoLayout.ts              # 基于 @dagrejs/dagre 的自动分层排版
│   │   └── graphAnalysis.ts           # 多视角滤镜与上下游 BFS 影响链分析
│   ├── __tests__/                     # Vitest 单元测试（11 文件 / 54 项）
│   └── components/                    # 画布节点、多选编排条、引擎同步条、宽屏表、富文本、检查器与弹窗
├── docs/
│   ├── PLAN.md                        # 产品规则、架构选型与迭代路线图
│   ├── AUDIT.md                       # 分阶段全项目安全与可靠性审查修复记录
│   └── assets/                        # README 预览截图
└── CHANGELOG.md                       # 版本更新日志
```

---

## 版本与路线图

版本号严格采用两段格式（逢 10 进 1）：`v1.0` → `v1.1` → … → `v1.9` → `v2.0`。

| 版本 | 状态 | 摘要 |
| --- | --- | --- |
| `v1.0` | 已完成 | Tauri v2（Rust）桌面壳重构、本地透明存储、拖线速建、Dagre 自动布局与基础交互 |
| `v1.1` | 已完成 | Rust 模型代理、独立配置、画布补丁引擎、离线静态体检与施工包导出 |
| `v1.2` | 已完成 | Markdown 反向导回同步与跨项目自定义节点模版 |
| `v1.3` | 已完成 | 更名「节点地图-KOKA」与定制图标、全局总表、列类型、`@引用` 与跨画布代理节点 |
| `v1.4` | 已完成 | 全面审查修复 10 项隐患；多视角滤镜、Trace、Pin、分屏、流程推演与实时体检 |
| `v1.5` | 已完成 | SSE 流式对话输出、节流自动保存、Vite 6 分包优化与窄屏推演浮层修复 |
| `v1.6` | 已完成 | Rust 模块化与单例连接池、SSE 后端取消、CSP 收紧、节点避让落点、Vitest 单测与表格/骨架排版修复 |
| `v1.7` | 已发行 | 无锚点 MD 拆卡导入、JSON/CSV 表格往返、红线规格锁、MD 内联格式/`@引用`、`TASK_PROMPT` 展开代理与长代理 ID 修复 |
| `v1.8` | 已完成 | 标题分类/状态优先级修复、总表红线筛选/角标/行内锁/排序、`useCanvasShortcuts` 抽离与 Vitest 扩充至 17 项 |
| `v1.9` | 已完成 | 服务与粘贴逻辑模块化、悬空 `@引用` 体检、红线锁上下文/跳过统计、跨画布推演跳转、Mermaid/Windows 保留名加固与 Vitest 19 项 |
| `v2.0` | 已完成 | 根治 `dist/` 堆积（`8.3 MB → 675 KB`）、Rust release 瘦身配置、拆分 `InspectorPanel`、源节点代理反向引用列表与删除提醒、Vitest 20 项 |
| `v2.1` | 已发行 | 内置「王国与恶魔」引导展示项目为默认项目（可自由编辑/删除、`0 错误 / 0 警告`）、Vitest 21 项与 Windows 安装包正式发行 |
| `v2.2` | 已完成 | 自定义右键菜单、`Delete` 删除与红线强锁定开关、左右侧栏折叠、崩溃保护/草稿兜底、全局设置面板、免鉴权本地 `.agent_bridge/` 目录信箱协作 |
| `v2.3` | 已完成 | 「智能助手」与设置页新增外部 Agent 一键接入提示词（一键复制、自动填入 `.agent_bridge` 真实路径），移除默认 `qwen2.5:7b` 占位显示误导，Vitest 24 项全通 |
| `v2.4` | 已完成 | 宽屏 Markdown 分屏编辑器与零依赖渲染、电子表格级 `TableModal`（键盘导航/光标粘贴/局部撤销/统计/CSV与MD导出）、光标处 `@` 补全、块移位与复制，Vitest 29 项全通 |
| `v2.5` | 已打包 | `@SHORT-ID:rowKey` 行级引用校验（含跨画布代理穿透与多段短 ID）、表格主键重复/缺键体检、基于 `CHANGES.md` 的增量 `TASK_PROMPT.md` 定向导出与本地 Token 预估、导出预览一键复制与图标按钮命中修复，Vitest 33 项全通 |
| `v2.6` | 已打包 | Tiptap v3 所见即所得 Markdown 写作（选中悬浮格式栏、`/` 斜杠快捷插块、可点击 `@引用` 蓝色胶囊、复选框直勾与角落 `MD 源码` 切换）、右侧可拖拽拉宽写作抽屉（`320px~55%` + 一键窄/宽切换，边看画布边写）、画布节点自由宽高缩放（`NodeResizer` + 卡片内 `nowheel` 滚动 + 拉大自动显示全文），Vitest 37 项全通 |
| `v2.7` | 已打包 | Windows 系统托盘后台驻留（关闭主窗口默认最小化到托盘运行、左键秒唤、右键显示/隐藏/开关/完全退出、单实例防双开自动唤出、隐藏/失焦前即时自动保存）、右侧写作栏全方位拉宽拉长与放大（常驻可视拖拽抓手最高拉宽至 `82%`、顶栏三档「加宽/放大/还原」、节点属性头部一键精简折叠、Markdown 块底部自由拖拽拉长与一键侧栏拉满高度）、修复编辑器内 `Ctrl+B` 加粗误触收起左栏 |
| `v2.8` | 已打包 | 右下角小地图自适应隐藏与手动开关（`ResizeObserver` 窄画布自动隐藏、随时临时展开/收起）、原生画布分组框（Sub-Flows 拓扑排序与坐标无损换算、拖入归组/拖出出组、6 色主题、`NodeResizer` 缩放、自适应包络、Dagre 与 Mermaid `subgraph` 导出适配）、`Ctrl+K` 全局命令面板升级（融合节点检索与 20+ 快捷命令），Vitest 43 项全通 |
| `v2.9` | 已发行 | 顶栏瘦身（目录状态胶囊 + 更多操作收纳）与切换模版/删除画布二次确认保护、右侧栏表格就地轻编辑（`InlineQuickTable`）、左侧模版拖拽精准落点与新建自动聚焦标题、画布双击连线就地速编气泡、Rust 本地回环模型无代理直连与 3 项真实 TCP HTTP SSE 集成测试（Rust 13/13、Vitest 43/43）及 GitHub Release `v2.9` 正式发行 |
| `v3.0` | 已发行 | 多项目工作区快切与资源管理器直达、画布框选多节点 6 向对齐/2 向等距分布/批量操作及 `Ctrl+C`/`Ctrl+V`/`Ctrl+D` 跨画布整组复制粘贴、游戏引擎数据表（JSON 对象数组与键值字典 / CSV）安全绑定与双向行/字段级差异同步、`App.tsx` 模块化拆解瘦身及 17 项全项目安全与可靠性审查加固（Vitest 54/54、Rust 19/19） |
| `v3.1` | 规划中 | 画布导图缩略导出（SVG / PNG 高清快照）与自定义快捷键映射 |

详细记录见 [CHANGELOG.md](CHANGELOG.md) 与 [docs/PLAN.md](docs/PLAN.md)。

---

## 许可

本项目源码公开托管于 GitHub（[Ri1035/game-canvas](https://github.com/Ri1035/game-canvas)）。
