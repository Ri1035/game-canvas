# 更新日志 (CHANGELOG)

版本号严格采用两段格式（逢 10 进 1）：`v1.0` → `v1.1` → … → `v1.9` → `v2.0`。

## v1.3 (2026-12-22)

### 变更
- **产品更名与品牌图标焕新**：项目正式更名为 **节点地图-KOKA**；使用自定义矢量图标（`节点地图1035.svg`）生成透明背景 `32x32.png`、`128x128.png`、`icon.png` 及多尺寸 `icon.ico`，并同步更新网页 favicon、顶部 Logo 与窗口标题。
- 升级应用与项目数据版本至 `v1.3`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `1.3.0`）。

### 新增
- 新增**全局总表视图**（[src/components/GlobalTableView.tsx](src/components/GlobalTableView.tsx)）：顶部一键切换「画布 / 总表」，支持按画布、节点类型、开发状态与关键词筛选，行内直改标题/类型/状态，多选批量修改状态（可 `Ctrl+Z` 单步撤回），以及一键定位画布节点或直开表格弹窗。
- 新增**表格列类型与单元格 `@引用`**：[src/components/TableModal.tsx](src/components/TableModal.tsx) 支持为每列设置「文本 / 数字 / 标签」类型；单元格输入 `@` 或点击图标弹出全项目节点与表格行选择器，在画布卡片摘要内渲染为可点击徽章并跨画布平滑飞跃跳转。
- 新增**跨画布代理 / 传送门节点**：属性检查器支持将任意节点「发送到其他画布」创建同步代理；代理节点实时镜像源节点内容（虚线框与来源徽章），双击即可跨画布跳转编辑源节点；Markdown 导出自动以 `PortalTo` 指针输出，避免重复 Token 消耗。

### 修复
- 修复宽屏表格 `@引用` 选择器浮层在小高度弹窗中遮挡右上角按钮及头部未固定（缺少 `shrink-0`）的问题。
- 修复全局总表视图「内容块 / 连线」列宽不足导致的折行问题。

## v1.2 (2026-12-22)

### 新增
- 新增 **Markdown 反向导回同步**（[src/utils/markdownImporter.ts](src/utils/markdownImporter.ts)）：
  - 解析带 `<!-- node:ID -->` 锚点的 `.md` 文件（兼容多选文件与直接粘贴文本），还原标题、类型、状态、Markdown 块与 GFM 表格（正确反转义 `\|` 与 `<br>`）。
  - 匹配已有 `shortId` 时增量更新文本块与表格块，**严格保留原有坐标、端口与全部图片块**；新节点按同名或当前画布自动追加。
  - 导入前提供变更预览确认弹窗，执行前单次 `pushHistory()` 支持一步 `Ctrl+Z` 撤回。
- 新增**自定义节点模版沉淀**（[src/services/templateStore.ts](src/services/templateStore.ts)）：
  - 属性检查器新增「存为模版」，支持跨项目持久化（桌面端存 `app_config_dir()/custom_templates.json`，浏览器端存独立 `localStorage`），自动剥离图片块保持轻量。
  - 左侧模版栏新增「我的自定义模版」分区，支持点击生成节点与悬停删除。
- 新增 Rust 后端命令 `pick_markdown_files`、`load_custom_templates`、`save_custom_templates`（[src-tauri/src/lib.rs](src-tauri/src/lib.rs)），并在顶部工具栏新增「导入 MD」按钮。

### 修复
- 修复顶部工具栏增加「导入 MD」后在中等窗口宽度下按钮文字折行的问题（补齐 `whitespace-nowrap shrink-0` 并优化响应式收起断点）。

### 变更
- 升级应用与项目数据版本至 `v1.2`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `1.2.0`）。

## v1.1 (2026-12-22)

### 新增
- 新增 Rust 后端安全配置与模型代理命令（[src-tauri/src/lib.rs](src-tauri/src/lib.rs)）：基于 `reqwest` 0.12（纯 `rustls-tls`）转发 `GET /models` 与 `POST /chat/completions`，绕开 WebView CORS；独立存储 `app_config_dir()/ai_settings.json`，确保 API Key 永不写入 `project.json`。
- 新增模型客户端 [src/services/aiClient.ts](src/services/aiClient.ts) 与设置弹窗 [src/components/AiSettingsModal.tsx](src/components/AiSettingsModal.tsx)：内置 **Ollama**、**LM Studio**、**OpenAI 兼容**、**DeepSeek** 预设，支持密钥显隐、模型列表拉取与创造度调节。
- 新增标准化画布补丁引擎 [src/services/canvasAgent.ts](src/services/canvasAgent.ts)：
  - 支持 `create_nodes`（含同批 `tempId` 互连）、`update_nodes`、`delete_nodes`、`create_edges`、`delete_edges`、`auto_layout`。
  - 严守操作前单次 `pushHistory()`，整批修改支持一键 `Ctrl+Z` 完整撤回。
  - 支持 `<think>` 标签剥离、代码块与平衡括号容错 JSON 提取，以及上下文序列化（严格排除图片块）。
  - 内置离线静态逻辑体检（`lintProject`：孤岛节点、死胡同 UI、断链连线、重复短 ID、空规格节点）与离线施工任务包生成器（`buildTaskPromptMarkdown` → `exports/TASK_PROMPT.md`）。
- 新增右侧可切换双标签工作台（`属性检查` / `智能助手`）及 [src/components/AssistantPanel.tsx](src/components/AssistantPanel.tsx)，内置 6 个快捷入口：扩写选中节点、灵感批量建图、本地静态体检、体检并修补、跨表数值验算、导出施工包。
- 顶部工具栏新增「助手」快捷切换按钮，点击体检问题条目可直接跨画布平滑飞跃定位。

### 修复
- 修复导出预览弹窗文件名标签栏在长文本时缺少 `shrink-0` 导致标签被垂直压缩裁切的问题。

### 变更
- 升级应用与项目数据版本至 `v1.1`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `1.1.0`）。
- Rust 单元测试新增 `normalize_openai_endpoint_handles_slashes_and_rejects_invalid`（共 6 项全通）。

## v1.0 (2026-12-22)

### 新增
- 完成 **Tauri v2（Rust）** 桌面端重构，彻底替换 Electron，复用系统 WebView2 并显著降低包体与内存占用。
- 新增 Rust 后端模块（[src-tauri/src/lib.rs](src-tauri/src/lib.rs)）：支持原生目录选择与上次项目目录记忆、原子写入 `project.json`、`assets/` 图片落盘与运行时 asset 协议放行、防路径穿越导出 `exports/` 及 `.snapshots/` 快照读写接口，并配套单元测试。
- 新增**拖线到空白处速建节点**：从任意连接点拖至画布空白松手，在鼠标位置弹出节点模版菜单并自动创建节点与连线。
- 新增**平滑聚焦跳转**：在属性检查器的输入/输出关联列表及自定义端口旁可一键 `setCenter` 飞跃定位目标节点。
- 新增**画布空白处 `Ctrl+V` 智能粘贴**：自动识别剪贴板内容——图片创建图片节点、TSV 表格创建表格节点、文本创建 Markdown 节点。
- 新增 **Dagre 一键自动整理布局**（`@dagrejs/dagre`），支持操作前单步 `pushHistory()` 撤销。
- 新增**图片预览尺寸档位切换**（小 / 中 / 大）。
- 新增属性检查器中的**短 ID 编辑**、**关联连线跳转**、**快照列表管理预留**及**已打开上次目录自动加载**。
- 建立项目开发计划文档 [docs/PLAN.md](docs/PLAN.md)、[CHANGELOG.md](CHANGELOG.md) 与 `.gitignore`。

### 修复
- 修复 [CanvasNode.tsx](src/components/CanvasNode.tsx) 暗黑模式未选中边框类被浅色类名覆盖的问题；将自定义端口区域移出内容滚动容器消除横向滚动条并校准 Handle 位置，同时在缩远 LOD 状态下保持自定义端口 Handle 挂载以防止连线隐藏。
- 修复 [TableModal.tsx](src/components/TableModal.tsx) TSV 粘贴时 `.trim()` 误删首/末空列制表符的问题。
- 修复 [markdownExporter.ts](src/utils/markdownExporter.ts) 同名/相似名画布导出文件名覆盖冲突与 Mermaid 特殊字符节点 ID 语法问题。
- 修复 [useProjectStore.ts](src/store/useProjectStore.ts) 新建连线时未继承模板虚线样式 `strokeDasharray` 的问题，以及导出后快照写回与保存状态不同步问题。
- 修复 [TopToolbar.tsx](src/components/TopToolbar.tsx) 未使用图标导入与暗黑模式下 `<select>` 下拉选项对比度不佳的问题。
- 修复图片上传在未绑定桌面目录时写入虚假 `assetPath`、以及 SVG `data:image/svg+xml;base64,` 解析正则不匹配的问题。
- 修复切换画布后视图未自动居中 `fitView` 的问题，以及 `postcss.config.js` 的 ESM 警告。

### 变更
- 移除 Electron 主进程/预加载脚本及相关依赖（`electron`、`concurrently`、`wait-on`）。
- 桌面端保存 `project.json` 时剥离已归档图片的冗余 `data:` URL，改用相对 `assets/` 路径与 Tauri asset 协议加载，显著减小项目文件体积。
- 统一项目、界面、导出数据与文档版本号为 `v1.0` 两段格式，清理仓库中的无关交接痕迹与临时注释。
