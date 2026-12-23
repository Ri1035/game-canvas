# 节点地图-KOKA 开发计划与架构文档

## 1. 产品定位与核心规则

节点地图-KOKA 是一款面向个人独立游戏策划与编码协作的可视化节点式游戏策划桌面软件。使用透明本地目录（JSON + Markdown）管理全部策划资产，天然兼容 Git 同步。

### 不可变更的产品规范

1. **视觉与主题**：默认暗黑工作台风格，支持一键切换浅色模式。
2. **10 种预设节点类型**（顶部色条与短 ID 前缀区分）：
   `flow (FLOW)`、`ui (UI)`、`mechanic (MECH)`、`character (CHAR)`、`data_table (DATA)`、`lore (LORE)`、`level (LVL)`、`quest (QST)`、`vfx_audio (VFX)`、`note (NOTE)`。
3. **5 态开发状态徽章**：`draft`（草稿）、`finalized`（已定稿）、`in_progress`（开发中）、`done`（已实现）、`rework`（待返工）。
4. **节点内部自由块混排**：支持 Markdown 文本块、表格块、图片块自由增删。
   - **表格块**：卡片内展示前 4 行摘要，双击弹出宽屏编辑器；支持 Excel / WPS / 飞书 Ctrl+V 粘贴、排序、筛选与列增删。
   - **图片块**：支持剪贴板粘贴与上传，桌面端自动归档到本地 `assets/` 目录并通过 Tauri asset 协议加载（不将大图 base64 写入 `project.json`）；画布支持折叠与小/中/大尺寸切换；图片下方必带描述框（留空时占位显示原文件名）；**图片本身及占位文件名永不随 Markdown 导出**。
5. **连线与端口**：不限连线类型，支持自由编辑文字标签与快捷连线模板；默认左右通用连接点 + 可添加具名输入/输出端口。
6. **画布组织与导航**：左侧目录树管理多张独立画布；右下角小地图（Minimap）与语义缩放 LOD（缩远自动简化为大标题色块）。
7. **本地存储布局**：用户自定义项目文件夹，透明存放 `project.json`、`assets/`、`exports/`、`.snapshots/`。
8. **Markdown 导出协议**：生成 `INDEX.md`（全局索引 + Mermaid 拓扑图）、分画布 `.md`（`<!-- node:ID -->` 锚点、元数据、正文与表格）以及增量变更单 `CHANGES.md`。
9. **安全与撤销护栏**：
   - 前端所有磁盘读写经由 `src/adapters/fsAdapter.ts`，禁止前端组件直接访问文件系统。
   - 所有批量修改画布操作（导入、自动布局、智能粘贴、批量指令等）必须在操作前调用单次 `pushHistory()`，保证一步 `Ctrl+Z` 完整撤回。
   - API Key 等密钥永不写入 `project.json`。

## 2. 技术选型与架构

- **桌面运行时**：Tauri v2（Rust 后端 + 系统 WebView2），替代 Electron，安装包从 ~150MB 降至 ~10MB 级。
- **前端界面**：React 18 + TypeScript + Vite 6 + `@xyflow/react` v12 + Zustand + Tailwind CSS + `@dagrejs/dagre`。
- **数据适配层**：`src/adapters/fsAdapter.ts` 自动识别 Tauri v2 桌面壳与浏览器预览模式（`localStorage` 兜底）。

### 复用开源方案选型记录

- 节点画布：`@xyflow/react` v12（使用 `node.measured` 与 `screenToFlowPosition`）。
- 自动分层布局：`@dagrejs/dagre` v2+/v3+（内置 TypeScript 类型，无需 `@types/dagre`）。
- 桌面对话框、托盘与单实例：`tauri-plugin-dialog` v2、`tauri` `tray-icon` 特性、`tauri-plugin-single-instance` v2 + Tauri `protocol-asset`（配合运行时 `asset_protocol_scope().allow_directory()`）。
- 图标与样式：`lucide-react` + Tailwind CSS（`class` 模式暗黑主题）。
- 所见即所得 Markdown 写作：`@tiptap/react` v3 + `@tiptap/markdown` + `@tiptap/extension-task-list/task-item` + `@tiptap/react/menus`（Floating UI 驱动 `BubbleMenu`）+ 自定义 `NodeRefExtension`（`@SHORT-ID` 蓝色可点击胶囊）。
- 节点尺寸缩放：`@xyflow/react` v12 原生 `<NodeResizer />`（宽/高自由拖拽，持久化至 `node.style`，配合 `nowheel` 卡片内滚动）。

## 3. 版本号规范

- 对外版本、Git 标签、Release、文档、界面及项目数据统一采用**两段版本号，逢 10 进 1**：
  `v1.0` → `v1.1` → … → `v1.9` → `v2.0`，**禁止**出现 `v1.0.0`、`1.11.0` 等多段版本号。
- 每次任务收尾前必须检查：构建/测试通过、Git 提交与远端推送同步、`CHANGELOG.md` 已记录变更。

## 4. 迭代路线图

### v1.0（已完成）：Tauri v2 Rust 重构与交互基线
- 完整切换至 Tauri v2 Rust 后端，移除 Electron 依赖与旧脚本。
- 实现目录选择与记忆、原子写入 `project.json`、`assets/` 归档与安全协议加载、防路径穿越导出及 `.snapshots/` 后端接口。
- 修复基线问题：边框配色优先级、TSV 粘贴裁切空白列、重名画布导出冲突、Mermaid 节点 ID 清洗、`onConnect` 虚线继承、切换画布自动 `fitView`、短 ID 编辑与端口对齐、SVG 图片粘贴解析。
- 补齐交互手感：拖线到空白处速建节点并连线、Inspector/端口平滑飞跃聚焦、空白处 `Ctrl+V` 智能粘贴、Dagre 一键自动整理布局、图片预览小/中/大尺寸切换。
- 建立公开 GitHub 仓库、`docs/PLAN.md`、`CHANGELOG.md` 与干净无水印的代码库。

### v1.1（已完成）：内置模型助手与画布指令引擎
- 新增 Rust 后端 `reqwest`（`rustls-tls`）代理与独立 `ai_settings.json` 存储，API Key 与 `project.json` 彻底隔离。
- 新增 `src/services/aiClient.ts` 与设置弹窗：支持 OpenAI 兼容、DeepSeek、Ollama、LM Studio 预设与模型列表拉取。
- 新增 `src/services/canvasAgent.ts`：定义 `create_nodes` / `update_nodes` / `delete_nodes` / `create_edges` / `delete_edges` / `auto_layout` 协议，整批操作前单次 `pushHistory()`。
- 右侧双标签升级（`属性检查` / `智能助手`），提供扩写选中节点、灵感批量建图、本地静态体检、体检修补、跨表数值验算、导出 `exports/TASK_PROMPT.md` 六项快捷入口。

### v1.2（已完成）：Markdown 反向导回与自定义模版
- 新增 `src/utils/markdownImporter.ts`：解析 `<!-- node:ID -->` 锚点并增量更新节点文本与表格（严格保留坐标、端口与图片块），支持多选文件/粘贴预览、新节点追加与单步撤销。
- 新增自定义节点模版沉淀（`src/services/templateStore.ts` + Rust 跨项目配置持久化），在左侧模版栏展示并支持删除。

### v1.3（已完成）：全局总表视图与跨画布引用
- 项目正式更名为 **节点地图-KOKA** 并替换为定制矢量图标（`public/app-icon.svg` 与多尺寸 PNG/ICO）。
- 顶部切换「画布 / 总表」视图，支持按类型、状态、画布、关键词筛选，行内编辑及多选批量修改状态。
- 表格列类型（文本/数字/标签）与单元格 `@引用` 选择器，支持在画布摘要中点击跨画布跳转。
- 跨画布代理节点（与源节点实时同步，双击跨画布跳转，导出为 `PortalTo` 指针）。

### v1.4（已完成）：专业审阅、推演与全项目审查修复
- 完成全面代码与安全审查并修复 10 项隐患（WebView2 资源 URL 剥离、代理节点只读镜像与跳转、`PortalTo` 反向导入保护、TSV 粘贴输入框误拦截、多 `@引用` 匹配、自环与撤销选中清理、Windows 保留文件名、`broken_portal` 体检等）。
- 新增多视角滤镜、上下游影响链 Trace（快捷键 `T`）、悬浮钉选参考窗、双画布对比分屏、流程步进推演 Walkthrough 及底部状态栏实时结构体检。
- 拆分 `src/components/CanvasModals.tsx` 降低 `src/App.tsx` 复杂度。

### v1.5（已完成）：SSE 流式输出、自动保存、分包优化与窄屏推演修复
- Rust 后端启用 `reqwest` `stream` + `futures-util`，新增 `ai_chat_completion_stream`（Tauri v2 `Channel` + UTF-8 字节行缓冲 + JSON 回退）；前端支持流式气泡、脉冲光标与「停止」按钮。
- 新增 1.5 秒节流自动保存（底部状态栏可开关并显示保存时间），并修复 React Flow 初始 `select`/`dimensions` 误触发「未保存」的问题。
- 优化 `vite.config.ts` 函数式 `manualChunks` 拆分 `react-vendor` / `graph-vendor` / `icons-vendor`，消除 >500 kB 构建警告。
- 修复 `1024×680` 窄屏同时开启分屏与推演时的浮层遮挡（`WalkthroughOverlay` 锚定画布内底部并优化侧栏响应宽度）。

### v1.6（已完成）：工程模块化、安全性、体验打磨与前端单测
- Rust 后端拆分为 `fs_ops.rs` / `ai_proxy.rs` / `lib.rs`（244 行）；通过 `AiRuntimeState` 复用 `reqwest::Client` 单例连接池，并实现 `cancel_ai_stream` 真正中止后端 SSE 拉流。
- 收紧 `tauri.conf.json` 生产 `csp`（`connect-src 'self' ipc: http://ipc.localhost`）并新增 `devCsp` 放行 Vite HMR。
- `canvasAgent.ts` 新增 `findFreeNodePosition` 避让落点算法；修复 `GlobalTableView` 标题/类型列宽截断；拉宽初始骨架节点间距消除连线标签挤压。
- `useProjectStore.ts` 切换 `structuredClone`，抽离 `src/hooks/useAutoSave.ts`；接入 Vitest 并新增 3 套核心单元测试（7/7 通过）。

### v1.7（已完成）：真实项目基准升级（无锚点 MD / JSON 表 / 红线锁 / 引用展开）
- 以真实 Godot 项目（`antagon-vs`，只读基准）实测验证：
  - 存量无锚点 Markdown（`00_START_HERE.md` / `03_战斗系统规格.md` / `01_设定与像素规格草案.md` / `ROSTER_SPEC.md`）导入从 `0` 提升至 `6 / 12 / 8 / 4` 个节点（`03_` 全部自动标为红线锁）。
  - 7 份真实 `game/data/*.json`（含嵌套 `phase_skills` / `region` / 键值对 `visuals.json`）通过 `tableDataCodec` 全部无损往返。
  - `TASK_PROMPT.md` 自动解析 `PTR-*` 代理目标并展开 `@DATA-03` / `@DATA-05` 表上下文（`702 → 1987` 字符，零图片泄露）。
- 卡片内 Markdown 渲染支持 `**加粗**`、`` `code` `` 与可点击 `@引用` 跨画布跳转；节点支持 `locked` 红线锁并在补丁引擎中受保护；`GlobalTableView` 放宽 `短 ID` 至 `w-32 whitespace-nowrap` 消除折行。
- 抽离共用 `src/utils/clone.ts` 消除剩余 `JSON.parse(JSON.stringify)`；Vitest 扩展至 **4 文件 / 13 项全通**。

### v1.8（已完成）：分类精度修复、总表红线筛选排序与快捷键抽离
- 修复 `markdownImporter.ts` 无锚点拆卡优先级（先标题关键词再回退正文，并将 `【规格 · 待实现】`/`【规格 · 目标】` 识别为 `finalized`）。
- `GlobalTableView.tsx` 新增红线角标、「仅红线」筛选、行内锁定开关与 4 列排序。
- 抽离 `src/hooks/useCanvasShortcuts.ts`；新增 `storeAndTsv.test.ts` 与标题优先级回归测试（Vitest 共 **5 文件 / 17 项通过**）。

### v1.9（已完成）：服务与粘贴模块化、`broken_ref` 体检、跨画布推演与导出加固
- 拆分 `canvasAgent.ts`（851 → 380 行）为 `patchParser.ts` / `projectLinter.ts` / `canvasAgent.ts`，抽离 `useCanvasPaste.ts` 并对 `CanvasNodeContext` 做 `useMemo` 复用。
- 新增 `broken_ref` 悬空 `@SHORT-ID` 体检（忽略代码块与 `@export`/`@onready`），在 `antagon-vs` 真实文档实测零误报；`serializeCanvasContext` 标出 `locked=true` 与 `portalTo`，`applyCanvasPatch` 报告 `skippedLocked`。
- `WalkthroughOverlay` 增加代理出边「跨画布」徽章与「跨画布跳源节点」按钮；`markdownExporter.ts` 共享 `renderMarkdownTable` 并加固 Windows 保留名与 Mermaid 特殊字符转义。
- Vitest 扩充至 **5 文件 / 19 项全通**，Rust **8/8 全通**；`ego-browser` 实测 `1440×900` 跨画布推演跳转与 `1024×680` 窄屏无报错。

### v2.0（已完成）：打包瘦身修复、检查器拆分与跨画布反向引用
- 新增 `scripts/clean-dist.mjs` 挂载为 `prebuild`，规避 Node v24.13.0 Windows 中文路径下 `fs.rmSync` 静默跳过删除导致的 `dist/` 堆积（`44 文件 / 8.3 MB → 8 文件 / 675 KB`）。
- 在 `src-tauri/Cargo.toml` 补齐 `[profile.release]` 体积优化（`opt-level = "s"`、`lto = true`、`codegen-units = 1`、`strip = true`）。
- 拆分 `InspectorPanel.tsx`（639 → 485 行）与 `InspectorSubViews.tsx`（294 行）；在 `graphAnalysis.ts` 新增 `findReferencingPortals`，支持源节点查看「被以下画布代理引用」并一键跨画布跳转，删除被引用源节点时弹出失效代理警告。
- Vitest 扩充至 **5 文件 / 20 项全通**，Rust **8/8 全通**；`ego-browser` 实测 `DATA-03 ↔ PTR-DATA-03` 双向跳转无误。

### v2.1（已发行）：默认引导展示项目与正式 Windows 打包发行
- 新增 `src/templates/showcaseProject.ts` 并设为默认初始项目（3 画布 / 17 节点 / 14 连线 / 4 红线锁 / 2 跨画布代理，`0 错误 / 0 警告`，可自由编辑删除或一键切换「极简空白画布」）。
- 使用定制矢量图标 `public/app-icon.svg` 与 `src-tauri/icons/icon.ico`（简体中文 NSIS `targets: ["nsis"]`）执行 `npm run tauri:build` 产出正式 Windows 安装包：**`2.65 MiB`**（`release/节点地图-KOKA_v2.1_x64-setup.exe`）与独立主程序 **`8.88 MiB`**（`release/节点地图-KOKA_v2.1.exe`），已同步上传至 GitHub Release `v2.1`。

### v2.2（已完成）：桌面体验补齐、崩溃保护、全局设置与免鉴权目录信箱 Agent 桥接
- 全局右键菜单（画布/节点/连线）、`Delete`/`Backspace` 快捷键、红线节点强锁定开关（默认开启，可切换）、左右侧栏可折叠（`Ctrl+B` / `Ctrl+\`）。
- 新增 `ErrorBoundary` 崩溃恢复页、全局异常捕获环缓、未绑定项目目录本地恢复草稿与 `beforeunload` 拦截。
- 新增顶栏齿轮「全局设置」弹窗与方案 A 本地 `.agent_bridge/` 目录信箱桥接（零端口、免 Token、执行前自动存快照、回执写入 `processed/*.result.json`）。
- 测试基线：Vitest **5 文件 / 21 项全通**，Rust **9/9 全通**。

### v2.3（已完成，待按需重新打包）：外部 Agent 一键接入提示词与默认模型提示修正
- 新增 `buildAgentConnectPrompt(projectDir)` 并在「智能助手」面板顶部及「全局设置 → Agent 协作」同步提供可展开、一键复制的 `.agent_bridge` 接入提示词卡片（含实时监听状态与直达信箱设置入口）。
- 清空 `DEFAULT_AI_SETTINGS.model` 与 Ollama 预设硬编码的 `qwen2.5:7b`，明确标注内置模型为可选项，消除“软件预装了 `qwen2.5:7b`”的误解。
- 测试基线：Vitest **6 文件 / 24 项全通**，Rust **9/9 全通**。

### v2.4（已完成）：表格与 Markdown 编辑 UX 全面升级（零新增重依赖）
- 新增 `MarkdownPreview.tsx`、`MarkdownModal.tsx`（分屏预览、工具栏、列表续写/缩进、双击卡片直开）、公共 `refOptions.ts` + `RefPickerPopover.tsx`（任意光标处 `@` 补全）。
- 重构 `TableModal.tsx`：电子表格键盘导航、光标位 TSV 粘贴切换、局部撤销/重做、sticky 表头、排序箭头、行插/复制与列移位、多行单元格编辑、主键重复与数值列统计提示、CSV / MD 表格导出。
- 强化 `InspectorSubViews.tsx` / `useProjectStore.ts`：块上移/下移/复制、保存与结构修改单步 `Ctrl+Z` 撤销、红线锁编辑提示。
- 测试基线：Vitest **7 文件 / 29 项全通**，Rust **9/9 全通**。

### v2.5（已完成并本地打包）：体检深化、增量施工包与桌面端全链路编译验收
- `projectLinter.ts` 新增 `@SHORT-ID:rowKey` 行级引用校验（支持跨画布代理穿透与多段短 ID 前缀）、`duplicate_table_key` 与 `empty_table_key` 表格主键体检（默认引导项目维持 `0 错误 / 0 警告`）。
- `markdownExporter.ts` 导出 `computeProjectDelta`；`projectLinter.ts` 新增 `estimatePromptTokens`（纯本地零依赖）与 `buildTaskPromptPackage` 增量施工包导出模式（含已删节点提示与 `@引用` 展开）。
- `AssistantPanel.tsx` 新增「增量施工包 (CHANGES)」入口及实时变更计数；`CanvasModals.tsx` 导出预览新增字符/行数/Token 预估与「复制全文」；`index.css` 新增 `button > svg { pointer-events: none; }` 修复图标按钮命中；`fs_ops.rs` 清理唯一 Clippy 提示。
- 本机完整补齐 Rust `1.100.1` (`stable-x86_64-pc-windows-msvc` + `clippy`) 与 Visual Studio 2022 C++ Build Tools，完成 `npm run tauri:build` 打包并输出 `节点地图-KOKA_v2.5_x64-setup.exe`（`2.67 MiB`）与 `节点地图-KOKA_v2.5.exe`（`8.92 MiB`）至本地 `节点地图/` 目录（已加入 `.gitignore`）。
- 测试基线：Vitest **7 文件 / 33 项全通**，Rust `cargo test` **9/9 全通**，`cargo clippy --all-targets -- -D warnings` **0 警告**。

### v2.6（已完成并本地打包）：所见即所得 Markdown 写作、可拉宽无遮罩抽屉与节点自由缩放
- 接入 Tiptap v3 + 官方 `@tiptap/markdown`（[RichMarkdownEditor.tsx](src/components/RichMarkdownEditor.tsx)、[richMarkdownExtensions.ts](src/utils/richMarkdownExtensions.ts)）：默认所见即所得富文本写作，支持选中悬浮气泡格式栏、`/` 斜杠快捷插块菜单、可点击跳转的蓝色 `@引用` 胶囊、待办复选框鼠标直勾，以及角落低调「MD 源码」开关；底层 100% 保持纯净 Markdown 往返。
- 右侧写作抽屉支持左边缘自由拖拽拉宽（`320px ~ 55%` 视口宽，持久化）与顶部一键窄/宽切换；画布双击 Markdown 块自动展宽并聚焦至右侧抽屉，告别全屏黑幕遮挡，真正实现边看画布边写作。
- 集成 `@xyflow/react` 原生 `<NodeResizer />`（宽+高 8 手柄自由缩放、仅拖宽时保留自动高、主动拖高/拖矮后启用卡片内 `nowheel` 独立滚动、右键/检查器一键恢复默认尺寸、单步 `Ctrl+Z` 撤销、Dagre 排版尺寸适配）；画布正文默认展示约 8~10 行防爆屏，拉大/拉高节点自动展开全文。
- 打包输出 `节点地图-KOKA_v2.6_x64-setup.exe`（`2.83 MiB`）与 `节点地图-KOKA_v2.6.exe`（`9.07 MiB`）至本地 `节点地图/` 目录。
- 测试基线：Vitest **8 文件 / 37 项全通**，Rust `cargo test` **9/9 全通**，`cargo clippy --all-targets -- -D warnings` **0 警告**，Vite 6 分包 **0 警告**。

### v2.7（已完成并本地重装验收）：系统托盘后台驻留、单实例唤醒与右侧栏拉宽拉长放大
- 启用 Tauri v2 `tray-icon` 与 `tauri-plugin-single-instance`：关闭主窗口默认最小化到任务栏托盘后台运行（`settings.json` 持久化 `closeToTray`，老配置无缝兼容），托盘支持左键秒唤、右键显示/隐藏/开关切换/完全退出，单实例防双开自动唤出原窗口；隐藏或窗口失焦时立刻自动保存落盘。
- 右侧写作栏升级为常驻可见的左边缘拖拽胶囊抓手（最高可拉宽至 `82%` 视口宽，拖动实时显示像素与占比）、顶栏三档一键切换（`加宽 48% / 放大 72% / 还原 380px`）、上方属性一键「精简头部」折叠及宽栏单行横排；Markdown 编辑框取消 `460px` 硬上限并新增底边拖拽拉长手柄与一键侧栏拉满高度。
- 修复 [src/hooks/useCanvasShortcuts.ts](src/hooks/useCanvasShortcuts.ts) 中 `Ctrl+B` 在编辑器聚焦时误收起左侧栏的冲突。
- 打包输出 `节点地图-KOKA_v2.7_x64-setup.exe`（`2.89 MiB`）与 `节点地图-KOKA_v2.7.exe`（`9.30 MiB`）至本地 `节点地图/` 目录并完成本机卸载旧版与重装实测。
- 测试基线：Vitest **8 文件 / 37 项全通**，Rust `cargo test` **10/10 全通**，`cargo clippy --all-targets -- -D warnings` **0 警告**，Vite 6 分包 **0 警告**。

### v2.8（已完成并本地重装验收）：小地图隐藏适配、画布原生分组框与全局命令面板升级
- **右下角小地图隐藏适配**：基于 `ResizeObserver` 监测画布真实可视尺寸，窄画布（宽 `< 580px` 或高 `< 380px`，如宽写作栏/分屏/窄屏）自动隐藏小地图释放视野，并支持右下角与全局设置随时手动隐藏/临时展开（持久化 `showMiniMap`）。
- **画布原生分组框（`@xyflow/react` v12 Sub-Flows）**：新增 [src/utils/groupUtils.ts](src/utils/groupUtils.ts) 与 [src/components/CanvasGroupNode.tsx](src/components/CanvasGroupNode.tsx)，严格保持父分组先于子节点的拓扑顺序，实现绝对/相对坐标无损换算、拖入归组/拖出出组、6 色主题、`NodeResizer` 缩放、双击改名、自适应包络、解散保留节点与单步 `Ctrl+Z` 撤销；全链路适配 Dagre 布局、Mermaid `subgraph` 导出、体检零误报与分组级 `TASK_PROMPT` 导出。
- **`Ctrl+K` 全局命令面板**：新增 [src/components/CommandPaletteModal.tsx](src/components/CommandPaletteModal.tsx) 融合节点/表格/正文/分组跨画布跳转与 20+ 快捷命令（支持 `>` 前缀与键盘导航）。
- 打包输出 `节点地图-KOKA_v2.8_x64-setup.exe`（`2.89 MiB`）与 `节点地图-KOKA_v2.8.exe`（`9.30 MiB`）至本地 `节点地图/` 目录并完成本机重装验收。
- 测试基线：Vitest **9 文件 / 43 项全通**，Rust `cargo test` **10/10 全通**，`cargo clippy --all-targets -- -D warnings` **0 警告**，Vite 6 分包 **0 警告**。

### v2.9（已发行并本地重装验收）：顶栏瘦身与确认保护、表格轻编辑、模版拖拽、连线速编与 SSE 真实联调
- **顶栏瘦身与高危操作二次确认**：新增通用 `<ConfirmDialog />`（[CanvasModals.tsx](src/components/CanvasModals.tsx)）；[TopToolbar.tsx](src/components/TopToolbar.tsx) 新增项目目录状态胶囊并将「打开/切换目录」「导入 MD」「版本快照」「切换项目模版（4 套）」收纳至「更多项目操作」菜单；切换模版与左侧删除画布接入二次确认。
- **右侧栏表格就地轻编辑（`InlineQuickTable`）**：[InspectorSubViews.tsx](src/components/InspectorSubViews.tsx) 支持直接点击改格、`+ 添加一行`、删行、展开全部行与单步 `Ctrl+Z` 撤销，同时保留「宽屏表」入口。
- **模版拖拽落点、新建聚焦与双击连线速编**：[SidebarTree.tsx](src/components/SidebarTree.tsx) 分组框及全部预设/自定义模版支持 HTML5 拖拽到画布任意位置（`screenToFlowPosition` + 16px 吸附），新建后自动展开头部并聚焦全选标题；画布双击连线弹出就地速编气泡（改标签 + 6 套样式点，单步撤销）。
- **Rust 本地回环直连与真实 TCP HTTP SSE 集成测试**：[ai_proxy.rs](src-tauri/src/ai_proxy.rs) 新增 `is_loopback_url` 无代理直连客户端并清理残留默认模型 `qwen2.5:7b`；新增 3 项基于真实本地 TCP HTTP 服务的 SSE 流式（含多字节 UTF-8 拆包）、取消中断与非 SSE JSON 回退集成测试；[vite.config.ts](vite.config.ts) 排除 `**/src-tauri/**` 监听修复 Windows 并行构建 `EBUSY`。
- 打包输出 `节点地图-KOKA_v2.9_x64-setup.exe`（`2.90 MiB`）与 `节点地图-KOKA_v2.9.exe`（`9.31 MiB`）至本地 `节点地图/` 目录，完成本机重装验收并同步发布 GitHub Release `v2.9`。
- 测试基线：Vitest **9 文件 / 43 项全通**，Rust `cargo test` **13/13 全通**，`cargo clippy --all-targets -- -D warnings` **0 警告**，Vite 6 分包 **0 警告**。

### v3.0（已发行并本地重装验收）：多项目工作区快切、多选对齐复制粘贴、引擎数据表双向差异同步、全项目安全加固与模块化重构
- **多项目工作区快切与目录直达**：`settings.json` 持久化 `recentProjects`（最多 10 项，自动校验存在性并登记至 `AuthorizedDirs` 白名单，兼容旧配置）；新增零 shell 拼接 `open_in_explorer` 直达项目根目录、`exports/`、`assets/`、`.snapshots/`；顶栏目录状态胶囊升级为多项目工作区下拉面板（切换前自动落盘并重置撤销栈/信箱去重）。
- **画布框选多节点对齐编排与跨画布整组复制粘贴**：新增 [src/utils/multiSelectUtils.ts](src/utils/multiSelectUtils.ts) 与 [src/components/MultiSelectToolbar.tsx](src/components/MultiSelectToolbar.tsx)，支持 6 向对齐、2 向等距分布（自动过滤已选父分组的子节点防双重位移并无损换算分组内外坐标）、一键套入新分组、批量改状态、批量切换红线锁与批量删除（单步 `Ctrl+Z` 撤销），右上角提供「平移 / 框选模式」快捷开关；全面支持 `Ctrl+A`、`Ctrl+C` / `Ctrl+V` 跨画布整组闭包复制粘贴（含具名端口 ID 重映射、内部连线保留与外部剪贴板零冲突仲裁）及 `Ctrl+D` 原地副本。
- **游戏引擎数据表（JSON / CSV）安全绑定与双向差异同步**：`TableBlock` 新增 `fileBinding`；Rust 后端新增 `AuthorizedDirs.engine_files` 白名单与写回前 `.bak` 自动备份；[src/utils/tableDataCodec.ts](src/utils/tableDataCodec.ts) 支持 `array_of_objects` 与 `key_value_object` 双形态 JSON / CSV 无损往返及 `computeTableSyncDiff` 行/字段级差异对比；新增 [src/components/TableEngineSyncBar.tsx](src/components/TableEngineSyncBar.tsx) 接入 `TableModal` 与侧栏表格块，拉取/写回前提供 Diff 预览确认。
- **全项目 17 项安全加固与 `App.tsx` 模块化瘦身**：完成 [docs/AUDIT.md](docs/AUDIT.md) 四阶段 17 项修复（`AuthorizedDirs` 目录白名单、`isUsableProject` 防覆盖、`project.json.bak` 备份、退出自动落盘、生产 CSP `script-src 'self'`、`CancelSignal` 毫秒级打断挂起 SSE、`sanitizePatch` 补丁清洗、信箱 2 MiB 与 800ms 稳定窗口、导入 `Group` 元数据与多文件 `IMP-*` 防覆盖、弹窗快捷键防冲突）；将 `src/App.tsx` 从 `2175` 行拆解至 `~1045` 行（抽离 `useProjectIO.ts`、`useCommandPaletteActions.ts`、`CanvasQuickPopovers.tsx`）。
- 打包输出 `节点地图-KOKA_v3.0_x64-setup.exe`（`2.97 MiB`）与 `节点地图-KOKA_v3.0.exe`（`9.54 MiB`）至本地 `节点地图/` 目录，完成本机重装与原生窗口抓屏核验并发布 GitHub Release `v3.0`。
- 测试基线：Vitest **11 文件 / 54 项全通**，Rust `cargo test` **19/19 全通**，`cargo clippy --all-targets -- -D warnings` **0 警告**，Vite 6 分包 **0 警告**。

### 后续演进方向（v3.1 规划中）
- 画布高清导图导出（SVG 矢量图 / PNG 透明底快照导出，支持导出整张画布或当前框选分组）。
- 自定义快捷键映射面板与节点多标签（Tags）交叉过滤。

## 5. 换设备交接与当前环境检查表

- **仓库基线**：`https://github.com/Ri1035/game-canvas.git`（公开仓库，分支 `main`，当前版本 `v3.0`，Git 标签与 GitHub Release 同步至 `v3.0`）。
- **本机目录与安装包约定**：
  - 源码目录：`C:\Users\29969\Desktop\KOKA\game-canvas`（已配置全局 Git 身份 `Ri1035 <koka2996978242@outlook.com>` 与 Windows Git Credential Manager 认证）。
  - 本地安装测试目录：`C:\Users\29969\Desktop\KOKA\game-canvas\节点地图`（已写入 `.gitignore`，存放 `节点地图-KOKA_v3.0_x64-setup.exe` 与便携版 `节点地图-KOKA_v3.0.exe`）。
- **本机完整开发与编译工具链（已就绪并全量验证，2026-12-23）**：
  - Node `v26.15.0` / npm `11.21.3`（PowerShell `CurrentUser` 策略 `RemoteSigned`）
  - Rust `1.100.1` (`stable-x86_64-pc-windows-msvc`) / Cargo `1.100.1` / Clippy `0.1.100`
  - Visual Studio 2022 C++ Build Tools（MSVC + Windows SDK）与 WebView2 Runtime（`155.0.4283.62`）
- **已验证通过（v3.0）**：
  - `npm test`：Vitest **11 文件 / 54 项全通**（~1.8s）。
  - `npm run build`：`scripts/clean-dist.mjs` + `tsc` + Vite 6 分包，**0 错误 / 0 警告**。
  - `cargo test --manifest-path src-tauri/Cargo.toml`：**19/19 全通**（含白名单鉴权、备份、信箱防抖与真实本地 TCP HTTP SSE 流式/挂起中断/回退集成测试）。
  - `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`：**0 错误 / 0 警告**。
  - `npm run tauri:build`：成功产出 `2.97 MiB` 简体中文 NSIS 安装包与 `9.54 MiB` 独立主程序，完成本机静默卸载旧版重装与原生窗口抓屏核验（`节点地图-KOKA v3.0`，生产 CSP 零白屏）并发布 GitHub Release `v3.0`。
  - 本地实机验证：浏览器与桌面双端实测多项目工作区下拉、框选模式与 `MultiSelectToolbar` 6 向对齐/2 向分布/原地副本 + 单步 `Ctrl+Z`、`DATA-03` 绑定引擎 JSON 写回与字段级 Diff 拉取恢复全部通过。
- **仓库外需单独备份/重配**：`%APPDATA%\com.ri1035.koka.nodemap\`（`settings.json`、`ai_settings.json`、`custom_templates.json`）及用户游戏设定项目目录（`project.json`、`project.json.bak`、`assets/`、`exports/`、`.snapshots/`）。
