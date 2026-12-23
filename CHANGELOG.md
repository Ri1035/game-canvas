# 更新日志 (CHANGELOG)

版本号严格采用两段格式（逢 10 进 1）：`v1.0` → `v1.1` → … → `v1.9` → `v2.0`。

## v3.0 (2026-12-23)

### 新增
- **多项目工作区快切与资源管理器直达**：
  - [src-tauri/src/fs_ops.rs](src-tauri/src/fs_ops.rs) 与 [src-tauri/src/lib.rs](src-tauri/src/lib.rs)：`AppSettings` 持久化 `recentProjects`（最多 10 项，规范化路径去重、倒序置顶、自动校验目录存在性并登记至 `AuthorizedDirs` 白名单，无缝兼容旧版 `settings.json`）；新增 `get_recent_projects`、`remove_recent_project` 与零 shell 拼接的 `open_in_explorer`（直调系统资源管理器打开项目根目录、`exports/`、`assets/`、`.snapshots/`）。
  - [src/components/TopToolbar.tsx](src/components/TopToolbar.tsx) 与 [src/hooks/useProjectIO.ts](src/hooks/useProjectIO.ts)：顶栏项目目录胶囊升级为多项目工作区下拉面板，支持查看完整路径、一键打开本地目录或 `exports/`、一键切换最近项目（切前自动落盘当前未保存改动并重置撤销栈与信箱去重态）及清理失效记录。
- **画布框选多节点对齐编排与跨画布整组复制粘贴**：
  - 新增 [src/utils/multiSelectUtils.ts](src/utils/multiSelectUtils.ts) 与 [src/components/MultiSelectToolbar.tsx](src/components/MultiSelectToolbar.tsx)：框选或多选 `≥ 2` 项时在画布顶部浮现毛玻璃编排条，支持 **6 向对齐**（左 / 水平居中 / 右 / 顶 / 垂直居中 / 底，自动过滤已选中父分组的子节点防父子双重位移，并无损换算分组内外绝对/相对坐标）、**2 向等距分布**（水平 / 垂直）、一键套入新分组、批量修改 5 态徽章、批量切换红线锁、复制、原地副本与批量删除（严格遵守红线强锁定保护，全部走单步 `Ctrl+Z` 原子撤销）；画布右上新增「平移 (`Shift` 框选) / 框选模式」一键切换开关。
  - [src/store/useProjectStore.ts](src/store/useProjectStore.ts)、[src/hooks/useCanvasShortcuts.ts](src/hooks/useCanvasShortcuts.ts)、[src/hooks/useCanvasPaste.ts](src/hooks/useCanvasPaste.ts) 与 [src/components/ContextMenu.tsx](src/components/ContextMenu.tsx)：全面支持 `Ctrl+A` 全选、`Ctrl+C` / `Ctrl+V` 节点与整组闭包复制粘贴（含组内成员、自定义具名端口 ID 重映射与内部连线保留，支持同画布阶梯偏移粘贴与跨画布粘贴，并与外部图片 / TSV 表格 / 文本剪贴板零冲突仲裁）及 `Ctrl+D` 原地创建副本。
- **游戏引擎数据表（JSON / CSV）安全绑定与双向差异同步**：
  - [src-tauri/src/fs_ops.rs](src-tauri/src/fs_ops.rs) 与 [src-tauri/src/lib.rs](src-tauri/src/lib.rs)：新增 `AuthorizedDirs.engine_files` 白名单（持久化于 `settings.json`），同时支持项目内安全相对路径（`resolve_safe_relative`）与经原生文件选择框授权的跨目录 `.json` / `.csv` 引擎数据表；新增 `pick_engine_table_file`、`read_engine_table_file`、`write_engine_table_file`（写回前自动生成同名 `.bak` 备份）。
  - [src/utils/tableDataCodec.ts](src/utils/tableDataCodec.ts)：支持 `array_of_objects`（对象数组）与 `key_value_object`（多态键值字典，自动还原无前导零数值、布尔与嵌套 JSON，同时保护文本列前导零字符串）双形态 JSON 与 CSV 无损往返，并新增主键/行号对齐的列、行与字段级差异计算器 `computeTableSyncDiff`。
  - 新增 [src/components/TableEngineSyncBar.tsx](src/components/TableEngineSyncBar.tsx) 并接入 [src/components/TableModal.tsx](src/components/TableModal.tsx) 与 [src/components/InspectorSubViews.tsx](src/components/InspectorSubViews.tsx)：支持绑定/解绑引擎文件、切换 JSON 形态、「从文件拉取」与「写回引擎文件」前弹出字段级 Diff 预览确认弹窗（拉取支持单步 `Ctrl+Z` 撤回），侧栏表格块同步展示绑定胶囊直达同步。

### 架构重构与全项目安全加固（17 项审查修复）
- **核心入口模块化瘦身**：将 [src/App.tsx](src/App.tsx) 从 `2175` 行拆解瘦身至 `~1045` 行（清除全部残留原生 `window.confirm`），独立抽离 [src/hooks/useProjectIO.ts](src/hooks/useProjectIO.ts)、[src/hooks/useCommandPaletteActions.ts](src/hooks/useCommandPaletteActions.ts) 与 [src/components/CanvasQuickPopovers.tsx](src/components/CanvasQuickPopovers.tsx)。
- **安全与数据防丢失（详见 [docs/AUDIT.md](docs/AUDIT.md) 阶段一）**：新增后端 `AuthorizedDirs` 规范化目录白名单鉴权覆盖全部文件读写/导出/快照/信箱命令；`isUsableProject()` 加载校验防止异常文件被默认项目覆盖；`project.json` 写入前自动保留 `project.json.bak` 且 `atomic_write_bytes` 绝不先删原文件；托盘与窗口退出统一经 `app-quit-requested` 先落盘再退出；收紧生产 CSP `script-src` 为 `'self'`。
- **Agent 桥接、AI 代理与补丁引擎加固（阶段二）**：[src-tauri/src/ai_proxy.rs](src-tauri/src/ai_proxy.rs) 新增零依赖 `CancelSignal` 与 `race_cancel()`（配合 60 秒帧读超时与 2 MiB 行限）实现毫秒级打断挂起 SSE 连接；[src/services/patchParser.ts](src/services/patchParser.ts) 新增 `sanitizePatch()` 入口体量/坐标清洗与分组框解散保护；目录信箱增加 2 MiB 上限与 800ms 写入稳定窗口并对齐回执协议说明。
- **导入导出与状态不变量加固（阶段三）**：[src/utils/markdownImporter.ts](src/utils/markdownImporter.ts) 补齐 `Group` 元数据识别与多文件 `IMP-*` 连续编号防覆盖；[src/utils/markdownExporter.ts](src/utils/markdownExporter.ts) 将 Mermaid `subgraph` ID 纳入去重集合；[src/store/useProjectStore.ts](src/store/useProjectStore.ts) 兜底失效 `activeCanvasId`、禁止分组连线与套娃代理；模态弹窗开启时自动屏蔽底层画布快捷键冲突。

### 测试与打包
- 新增 [src/__tests__/fsSafety.test.ts](src/__tests__/fsSafety.test.ts) 与 [src/__tests__/v30MultiSelectAndEngineSync.test.ts](src/__tests__/v30MultiSelectAndEngineSync.test.ts)，扩充 [src/__tests__/canvasAgent.test.ts](src/__tests__/canvasAgent.test.ts)、[src/__tests__/markdownSync.test.ts](src/__tests__/markdownSync.test.ts) 与 [src/__tests__/storeAndTsv.test.ts](src/__tests__/storeAndTsv.test.ts)：Vitest 提升至 **11 文件 / 54 项全通**；Rust `cargo test` 提升至 **19/19 全通**；`cargo clippy --all-targets -- -D warnings` **0 警告**；Vite 6 生产构建 **0 警告**。
- 本地 Chromium 实机全链路验收通过：多项目工作区下拉面板、框选模式切换、`Ctrl+A` 多选编排条对齐/分布/原地创建副本与单步 `Ctrl+Z` 撤回、`DATA-03` 绑定 `data/skills_v30.json` 写回与改格后拉取弹出字段级 Diff 预览确认均全部通过。
- 完成 `npm run tauri:build` 正式打包、本机静默卸载旧版重装与原生窗口抓屏核验（主窗口标题 `节点地图-KOKA v3.0`，生产 CSP 渲染正常无白屏），并同步发布 GitHub Release `v3.0`：产出简体中文 Windows NSIS 安装包 **`2.97 MiB`**（`3,113,989` 字节，`节点地图/节点地图-KOKA_v3.0_x64-setup.exe`）与独立主程序 **`9.54 MiB`**（`10,001,920` 字节，`节点地图/节点地图-KOKA_v3.0.exe`）。

### 变更
- 按逢 10 进 1 两段版本号规则升级应用与项目数据版本至 `v3.0`，同步更新 [README.md](README.md)、[docs/PLAN.md](docs/PLAN.md) 与 [docs/AUDIT.md](docs/AUDIT.md)。

## v2.9 (2026-12-23)

### 新增
- **顶栏瘦身与高危操作二次确认保护**：
  - [src/components/CanvasModals.tsx](src/components/CanvasModals.tsx)：新增通用 `<ConfirmDialog />` 二次确认弹窗组件，支持危险红/常规蓝两种视觉层级。
  - [src/components/TopToolbar.tsx](src/components/TopToolbar.tsx) 与 [src/App.tsx](src/App.tsx)：顶部工具栏新增项目目录状态胶囊（已绑定显示当前目录名；未绑定显示「未绑目录 · 存本地」并支持一键绑定目录），将「打开/切换目录」「导入 MD」「版本快照」与 4 套「切换项目模版」收纳进「更多项目操作」下拉菜单，大幅降低顶栏拥挤度。
  - 切换项目模版与左侧栏删除画布（[src/components/SidebarTree.tsx](src/components/SidebarTree.tsx)）全面接入 `<ConfirmDialog />` 二次确认，防止误操作丢失画布内容。
- **右侧栏表格块就地轻编辑（`InlineQuickTable`）**：
  - [src/components/InspectorSubViews.tsx](src/components/InspectorSubViews.tsx)：右侧属性栏中的表格块不再仅显示只读预览，支持直接点击任意单元格就地编辑、实时落盘并单步 `Ctrl+Z` 撤销，提供「`+ 添加一行`」、单行快速删除、默认展示前 6/10 行并支持一键展开全部行；宽屏大表仍保留块头「宽屏表」直达入口。
- **左侧模版拖拽精准落点与新建自动聚焦标题**：
  - [src/components/SidebarTree.tsx](src/components/SidebarTree.tsx)、[src/components/InspectorPanel.tsx](src/components/InspectorPanel.tsx) 与 [src/App.tsx](src/App.tsx)：左侧「新建画布分组框」、全部预设模版与自定义模版全面支持 HTML5 拖拽（`application/x-koka-template`），拖放到画布任意位置经 `screenToFlowPosition` 与 16px 网格吸附精准创建节点/分组；新建后自动展开右侧属性头部并聚焦全选「节点标题」输入框，拿来即写。
- **画布双击连线就地速编气泡**：
  - [src/App.tsx](src/App.tsx)：为 `<ReactFlow>` 接入 `onEdgeDoubleClick`，双击画布任意连线或连线文字标签即在落点处弹出就地速编浮层，支持自动聚焦修改连线标签与 6 个连线样式彩色点一键套用，回车提交且单步 `Ctrl+Z` 可完整撤回。
- **Rust 本地回环模型直连与真实 TCP HTTP SSE 端到端联调**：
  - [src-tauri/src/ai_proxy.rs](src-tauri/src/ai_proxy.rs)：新增 `is_loopback_url` 与 `.no_proxy()` 无代理直连连接池（`local_short_client` / `local_chat_client` / `local_stream_client`），彻底避免系统开启本机代理时无法访问本地 Ollama / LM Studio；清理后端 `AiSettings::default().model` 残留默认值 `qwen2.5:7b`；抽离共用生产函数 `execute_chat_completion_stream`，基于真实本地 TCP HTTP 服务新增 3 项端到端集成测试（多字节中文 UTF-8 跨 TCP 分片拆包流式解码 + `[DONE]`、首帧后 `cancel_stream` 即时中止并释放槽位、非 SSE JSON 回退解析）。

### 修复
- **Windows 并行开发 Vite 文件锁崩溃修复**：[vite.config.ts](vite.config.ts) 在 `server.watch.ignored` 中新增 `**/src-tauri/**`，根治 Windows 下边运行 `vite` 边编译 Rust 时因监听 `.dll` 产物触发 `EBUSY` 崩溃的问题。

### 测试与打包
- Vitest **9 文件 / 43 项全通**；Rust `cargo test` 提升至 **13/13 全通**（含全部 3 项真实本地 TCP HTTP SSE 集成测试）；`cargo clippy --all-targets -- -D warnings` **0 警告**；Vite 6 生产构建 **0 警告**。
- 本地 Chromium 实机验收通过：顶栏目录状态胶囊与「更多项目操作」菜单、切换模版二次确认弹窗、宽栏表格 `12 行 × 8 列` 就地增行与改格、9 项 `draggable` 模版拖拽与新建自动聚焦标题、自动排版后双击连线标签弹出速编气泡并回车保存全部通过。
- 完成 `npm run tauri:build` 正式打包、本机卸载旧版重装启动验收（主窗口标题 `节点地图-KOKA v2.9`）并同步发布 GitHub Release `v2.9`：产出简体中文 Windows NSIS 安装包 **`2.90 MiB`**（`3,040,839` 字节，`节点地图/节点地图-KOKA_v2.9_x64-setup.exe`）与独立主程序 **`9.31 MiB`**（`9,766,912` 字节，`节点地图/节点地图-KOKA_v2.9.exe`）。

### 变更
- 按逢 10 进 1 规则升级应用与项目数据版本至 `v2.9`（`Cargo.toml` / `package.json` 机器清单记为 `2.9.0`），同步更新 [README.md](README.md) 与 [docs/PLAN.md](docs/PLAN.md)。

## v2.8 (2026-12-23)

### 新增
- **右下角小地图自适应隐藏与手动开关**：
  - [src/hooks/useAppSettings.ts](src/hooks/useAppSettings.ts)、[src/App.tsx](src/App.tsx) 与 [src/components/SettingsModal.tsx](src/components/SettingsModal.tsx)：新增持久化偏好 `showMiniMap` 及 `ResizeObserver` 画布真实尺寸监听；当画布可视宽度 `< 580px` 或高度 `< 380px`（如右侧写作栏拉宽放大、开启分屏或窄屏窗口）时自动隐藏小地图避免遮挡节点，在右下角保留轻巧的「小地图(已适配隐藏)」胶囊按钮支持随时临时展开；宽屏时可随时手动隐藏/展开，并在设置页提供同步开关。
- **画布原生分组框（`@xyflow/react` v12 Sub-Flows）**：
  - 新增 [src/utils/groupUtils.ts](src/utils/groupUtils.ts) 与 [src/components/CanvasGroupNode.tsx](src/components/CanvasGroupNode.tsx)：严格维持节点数组中**父分组节点先于子节点**的拓扑排序（`sortNodesParentsFirst`），实现画布绝对坐标与父级相对坐标的无损双向换算（`assignNodeToGroup`）、拖入分组松手自动归组/拖出边界自动出组（`findContainingGroup`）、自由缩放边框（`NodeResizer`）、6 套柔和主题配色、双击分组标题原地改名、自适应包络子节点与解散分组保留全部节点；分组框全部走单步 `pushHistory()` 撤销。
  - [src/store/useProjectStore.ts](src/store/useProjectStore.ts)、[src/components/InspectorPanel.tsx](src/components/InspectorPanel.tsx)、[src/components/ContextMenu.tsx](src/components/ContextMenu.tsx) 与 [src/components/SidebarTree.tsx](src/components/SidebarTree.tsx)：新增分组框专属检查器（组名、6 色切色板、成员定位/移出、自适应收紧、解散）、普通节点「所属分组」下拉归属、右键「在此处新建分组框 / 套入新分组框 / 移出分组 / 解散分组」以及左侧栏「新建画布分组框」快捷入口；删除分组框自动保留子节点坐标不丢失。
  - 全链路生态适配：[src/utils/autoLayout.ts](src/utils/autoLayout.ts) 排版后自动重新包络分组框；[src/utils/markdownExporter.ts](src/utils/markdownExporter.ts) 导出 Mermaid `subgraph` 与 `- **Group**:` 元数据且不把空分组框污染为业务节点；[src/services/projectLinter.ts](src/services/projectLinter.ts) 豁免纯分组容器的孤岛/空节点误报，选中分组框导出 `TASK_PROMPT` 自动打包该分组全部成员；[src/components/GlobalTableView.tsx](src/components/GlobalTableView.tsx) 与底栏状态统计同步区分节点与分组计数。
- **`Ctrl+K` 全局命令面板升级**：
  - 新增 [src/components/CommandPaletteModal.tsx](src/components/CommandPaletteModal.tsx) 替换原单一搜索弹窗（清理 [src/components/CanvasModals.tsx](src/components/CanvasModals.tsx) 冗余代码）：融合跨画布节点/正文/表格/分组检索与 20+ 常用快捷指令（新建分组框、新建画布、自动排版、切换小地图、放大写作栏、切换视图、导出/导入 MD、切换视角、推演、分屏、开关主题、打开设置等），支持 `>` 前缀快速筛命令、范围胶囊切换与全键盘 `↑`/`↓`/`Enter`/`Esc` 操作。

### 测试与打包
- 新增 [src/__tests__/groupsAndPalette.test.ts](src/__tests__/groupsAndPalette.test.ts)（6 项），Vitest 提升至 **9 文件 / 43 项全通**；Rust `cargo test` **10/10 全通**，`cargo clippy --all-targets -- -D warnings` **0 警告**；Vite 6 生产构建 **0 警告**。
- 本地 Chromium 实机验收小地图手动隐藏/展开、拉宽侧栏后窄画布（`192px`）自动隐藏与还原恢复、`Ctrl+K` 命令面板执行 `> 分组` 建组与跨画布跳转 `DATA-03`、右键节点「套入新分组框」及解散全程保持结构体检 0 误报。
- 完成 `npm run tauri:build` 正式打包并重装本机验收：产出简体中文 Windows NSIS 安装包 **`2.89 MiB`**（`3,034,356` 字节，`节点地图/节点地图-KOKA_v2.8_x64-setup.exe`）与独立主程序 **`9.30 MiB`**（`9,756,160` 字节，`节点地图/节点地图-KOKA_v2.8.exe`）。

### 变更
- 按逢 10 进 1 规则升级应用与项目数据版本至 `v2.8`（`Cargo.toml` / `package.json` 机器清单记为 `2.8.0`），同步更新 [README.md](README.md) 与 [docs/PLAN.md](docs/PLAN.md)。

## v2.7 (2026-12-22)

### 新增
- **Windows 系统托盘后台驻留与单实例唤醒**：
  - [src-tauri/Cargo.toml](src-tauri/Cargo.toml) 启用 Tauri v2 官方 `tray-icon` 特性并接入 `tauri-plugin-single-instance`。
  - [src-tauri/src/lib.rs](src-tauri/src/lib.rs) 与 [src-tauri/src/fs_ops.rs](src-tauri/src/fs_ops.rs) 实现原生系统托盘（左键单击/双击立即唤出并聚焦主窗口；右键提供「显示主窗口」「隐藏到托盘」「关闭窗口时最小化到托盘」勾选开关与「完全退出」）、主窗口关闭拦截（默认隐藏到托盘后台运行，并在 `settings.json` 持久化开关状态兼容旧版配置）以及单实例保护（后台驻留时再次双击图标自动唤出原窗口而不双开）。
  - [src/adapters/fsAdapter.ts](src/adapters/fsAdapter.ts)、[src/hooks/useAutoSave.ts](src/hooks/useAutoSave.ts)、[src/hooks/useAppSettings.ts](src/hooks/useAppSettings.ts) 与 [src/components/SettingsModal.tsx](src/components/SettingsModal.tsx)：新增托盘状态双向实时同步、隐藏到托盘或窗口失焦时即时自动保存落盘，以及「全局设置 → 通用与保护」中的关闭到托盘开关与桌面端「完全退出」按钮。
- **右侧写作栏全方位拉宽、拉长与一键放大体验**：
  - [src/App.tsx](src/App.tsx) 与 [src/hooks/useAppSettings.ts](src/hooks/useAppSettings.ts)：将右侧栏左边缘拖拽手柄升级为常驻可见的居中胶囊抓手（拖动中实时浮现 `px · %` 提示，双击恢复 `380px`），最大拉宽上限从 `55%` 放宽至 **`82%`** 视口宽（持久化上限 `1800px`）；顶部升级为清晰带字的三档快捷按钮（`加宽 48%` → `放大 72%` → `还原 380px`），全程保留左侧画布可见。
  - [src/components/InspectorPanel.tsx](src/components/InspectorPanel.tsx)：新增「精简头部 / 展开属性」一键折叠开关，可将上方标题/类型/状态/添加块折叠成紧凑单行摘要条释放纵向写作空间；宽栏模式下自动将标题、类型与状态合并为单行横排。
  - [src/components/InspectorSubViews.tsx](src/components/InspectorSubViews.tsx) 与 [src/components/RichMarkdownEditor.tsx](src/components/RichMarkdownEditor.tsx)：取消侧栏 Markdown 块 `max-h-[460px]` 硬截断，新增底边显式上下拖拽拉长手柄（`150px ~ 1200px`，双击恢复自适应）与块头部一键「侧栏拉满高度」切换；宽栏状态下自动切换为更舒展的字号与行距。

### 修复
- **编辑器加粗快捷键冲突修复**：[src/hooks/useCanvasShortcuts.ts](src/hooks/useCanvasShortcuts.ts) 为 `Ctrl+B` 增加 `!isEditingText` 保护，避免在富文本写作时按 `Ctrl+B` 加粗误收起左侧目录栏。

### 测试与打包
- Vitest **8 文件 / 37 项全通**；Rust `cargo test` 提升至 **10/10 全通**（新增旧版 `settings.json` 兼容默认 `closeToTray: true` 单测）；`cargo clippy --all-targets -- -D warnings` **0 警告**；Vite 6 生产构建 **0 警告**。
- 本地 Chromium 实机验收左边缘拉宽至 `66%`、三档切换（`380px / 768px / 1152px`）、精简头部释放 `156px`、底边自由拉长（`+200px`）、一键拉满（`646px`）、`Ctrl+B` 无冲突及设置页托盘项全部通过；桌面端真机实测关闭主窗口后进程留驻托盘后台运行、二次启动单实例自动唤回原窗口。
- 完成 `npm run tauri:build` 正式打包：产出简体中文 Windows NSIS 安装包 **`2.89 MiB`**（`3,028,558` 字节，`节点地图/节点地图-KOKA_v2.7_x64-setup.exe`）与独立主程序 **`9.30 MiB`**（`9,747,968` 字节，`节点地图/节点地图-KOKA_v2.7.exe`）。

### 变更
- 按逢 10 进 1 规则升级应用与项目数据版本至 `v2.7`（`Cargo.toml` / `package.json` 机器清单记为 `2.7.0`），同步更新 [README.md](README.md) 与 [docs/PLAN.md](docs/PLAN.md)。

## v2.6 (2026-12-22)

### 新增
- **所见即所得（WYSIWYG）Markdown 写作体验（Tiptap v3 + `@tiptap/markdown`）**：
  - 新增 [src/utils/richMarkdownExtensions.ts](src/utils/richMarkdownExtensions.ts) 与 [src/components/RichMarkdownEditor.tsx](src/components/RichMarkdownEditor.tsx)：默认直接渲染标题、加粗、斜体、删除线、列表、引用、代码块与分割线，底层保持 100% 标准 Markdown 无损存储与双向同步。
  - **选中文字悬浮格式气泡栏**：拖选正文即在选区上方弹出快捷格式栏（标题 / 加粗 / 斜体 / 删除线 / 行内代码 / 引用 / 待办 / 清除格式），并采用稳定引用避免重复触发事务循环。
  - **输入 `/` 唤出斜杠快捷块菜单**：支持中英文关键字检索（二级/三级标题、无序/有序列表、待办清单、引用、代码块、分割线、插入 `@引用`），中文 IME 组合态安全隔离。
  - **可点击 `@引用` 蓝色胶囊**：通过自定义 `NodeRefExtension` 原生对接 `@tiptap/markdown` 分词与序列化，将 `@SHORT-ID` / `@SHORT-ID:rowKey` 渲染为可点击跨画布跳转的蓝色胶囊（自动忽略邮箱与行内代码），同时支持光标处输入 `@` 实时补全。
  - **待办复选框直勾与角落 `MD 源码` 开关**：`- [ ]` / `- [x]` 清单可直接鼠标勾选并实时写回底层 Markdown；右上角保留低调「MD 源码」开关，方便批量粘贴原生 Markdown。
  - [src/components/InspectorSubViews.tsx](src/components/InspectorSubViews.tsx) 与 [src/components/MarkdownModal.tsx](src/components/MarkdownModal.tsx) 全面接入 `RichMarkdownEditor`。
- **可拖拽拉宽的右侧写作抽屉（边看画布边写）**：
  - [src/hooks/useAppSettings.ts](src/hooks/useAppSettings.ts) 新增持久化 `sidebarRightWidth`（`320px ~ 55%` 视口宽）。
  - [src/App.tsx](src/App.tsx) 为右侧栏增加左边缘自由拖拽调宽手柄（双击复位 `360px`）与顶部一键「窄 / 宽」切换按钮；双击画布卡片上的 Markdown 块默认直接展宽并聚焦至右侧写作抽屉，不再弹出遮挡画布的全屏黑幕（仍保留右上角可选「独立大窗」入口）。
- **画布节点自由放大缩小与动态正文展示**：
  - [src/store/useProjectStore.ts](src/store/useProjectStore.ts) 新增 `resizeNode` / `resetNodeSize`（持久化于 `node.style.width / height`，支持边界钳制与单步 `Ctrl+Z` 撤销）；[src/utils/autoLayout.ts](src/utils/autoLayout.ts) 适配自定义宽高防止排版重叠。
  - [src/components/CanvasNode.tsx](src/components/CanvasNode.tsx) 集成 `@xyflow/react` 原生 `<NodeResizer />`（8 手柄自由拖宽/拖高，拖动实时跟手；仅拖宽时保持高度自适应，主动拖高/拖矮后锁定高度并启用卡片内 `nowheel` 独立滚轮不误缩放画布）；未拉大时正文默认限 8~10 行防爆屏，拉大/拉高节点自动展示全文；将 LOD 折叠阈值优化为 `zoom < 0.32`。
  - [src/components/InspectorPanel.tsx](src/components/InspectorPanel.tsx) 与 [src/components/ContextMenu.tsx](src/components/ContextMenu.tsx) 为自定义尺寸节点新增「恢复默认尺寸」快捷入口。

### 优化与构建
- [vite.config.ts](vite.config.ts) 细化分包新增 `prosemirror-vendor`（`74 KB` gz）与 `tiptap-vendor`（`96 KB` gz），全量生产构建保持 **0 警告**。

### 测试与打包
- 新增 [src/__tests__/richMarkdown.test.ts](src/__tests__/richMarkdown.test.ts)（4 项），Vitest 提升至 **8 文件 / 37 项全通**；Rust `cargo test` **9/9 全通**，`cargo clippy --all-targets -- -D warnings` **0 警告**；浏览器实机验证所见即所得写作、选中悬浮气泡、`/` 菜单、`@DATA-03` 胶囊跨画布跳转、抽屉宽窄切换与鼠标拖拽 8 手柄缩放/复位全部正常。
- 完成 `npm run tauri:build` 正式打包：产出简体中文 Windows NSIS 安装包 **`2.83 MiB`**（`2,971,814` 字节，`节点地图/节点地图-KOKA_v2.6_x64-setup.exe`）与独立主程序 **`9.07 MiB`**（`9,515,008` 字节，`节点地图/节点地图-KOKA_v2.6.exe`）。

### 变更
- 按逢 10 进 1 规则升级应用与项目数据版本至 `v2.6`（`Cargo.toml` / `package.json` 机器清单记为 `2.6.0`），同步更新 [README.md](README.md) 与 [docs/PLAN.md](docs/PLAN.md)。

## v2.5 (2026-12-22)

### 新增
- **行级引用与表格主键体检**：
  - 在 [src/services/projectLinter.ts](src/services/projectLinter.ts) 新增 `broken_row_ref` 校验：解析 `@SHORT-ID:rowKey`（支持跨画布代理节点穿透至源节点表格及 `PTR-DATA-03` 类多段短 ID 前缀），核对目标节点全部表格第 1 列主键存在性；节点本身缺失时不重复告警。
  - 新增 `duplicate_table_key` 与 `empty_table_key` 表格主键体检：自动识别重复主键与非空行缺失第 1 列主键，同时忽略纯空行；默认引导项目「王国与恶魔」保持 **0 错误 / 0 警告**。
- **基于 `CHANGES.md` 的增量施工包与本地 Token 预估**：
  - 在 [src/utils/markdownExporter.ts](src/utils/markdownExporter.ts) 导出共用 `computeProjectDelta(project)`，复用与 `CHANGES.md` 一致的 Markdown 哈希计算新增/修改/删除差异。
  - 在 [src/services/projectLinter.ts](src/services/projectLinter.ts) 新增零依赖中英混合预算估算 `estimatePromptTokens(text)` 与 `buildTaskPromptPackage(project, selectedNodeId, { mode })`，支持按增量差异跨画布提取变更节点、附带已删除节点清理清单、展开关联 `@引用` 表与代理源节点并严格排除图片；尚无导出基线时自动回退并给出提示。
  - 在 [src/components/AssistantPanel.tsx](src/components/AssistantPanel.tsx) 新增「增量施工包 (CHANGES)」快捷入口与实时变更数量徽标；在 [src/components/CanvasModals.tsx](src/components/CanvasModals.tsx) 的导出预览弹窗顶部新增字符数、行数、预估 Token 徽标与「复制全文」按钮。

### 修复与优化
- **按钮图标点击命中修复**：在 [src/index.css](src/index.css) 为 `button > svg` 增加 `pointer-events: none`，并在 [src/components/TopToolbar.tsx](src/components/TopToolbar.tsx) 补充视图切换按钮 `aria-label`，消除纯图标按钮点击与自动化定位被内部 `<svg>` 拦截的问题。
- **Rust Clippy 零警告清理**：优化 [src-tauri/src/fs_ops.rs](src-tauri/src/fs_ops.rs) 快照列表排序为 `sort_by_key(|a| std::cmp::Reverse(a.created_at_ms))`。
- **本地安装包输出目录约定**：在 [`.gitignore`](.gitignore) 新增忽略 `节点地图/`，供本地存放手动安装测试产物。

### 测试与打包
- 在 [src/__tests__/canvasAgent.test.ts](src/__tests__/canvasAgent.test.ts) 新增 4 项单元测试，Vitest 提升至 **7 文件 / 33 项全通**；Rust `cargo test` **9/9 全通**，`cargo clippy --all-targets -- -D warnings` **0 警告**；`npm run build` 0 警告；浏览器端实机验证通过。
- 完成 `npm run tauri:build` 正式打包：产出简体中文 Windows NSIS 安装包 **`2.67 MiB`**（`2,804,202` 字节，`节点地图/节点地图-KOKA_v2.5_x64-setup.exe`）与独立主程序 **`8.92 MiB`**（`9,351,168` 字节，`节点地图/节点地图-KOKA_v2.5.exe`）。

### 变更
- 按逢 10 进 1 规则升级应用与项目数据版本至 `v2.5`（`Cargo.toml` / `package.json` 机器清单记为 `2.5.0`），并同步更新 [README.md](README.md) 与 [docs/PLAN.md](docs/PLAN.md)。

## v2.4 (2026-12-22)

### 新增
- **宽屏 Markdown 分屏编辑器与安全零依赖渲染**：
  - 新增 [src/components/MarkdownPreview.tsx](src/components/MarkdownPreview.tsx)（纯 React 元素渲染，无 `dangerouslySetInnerHTML`），支持标题、无序/有序列表、复选框、引用块、代码块、分割线、`**粗体**`、`*斜体*`、`~~删除线~~`、`` `code` ``、安全 `http(s)` 链接与可点击 `@SHORT-ID` 跨画布跳转。
  - 新增 [src/components/MarkdownModal.tsx](src/components/MarkdownModal.tsx)：支持 **编辑 / 分屏 / 预览** 三模式切换、极简快捷工具栏、`Tab`/`Shift+Tab` 缩进、`Enter` 自动续写列表与复选框（空项退出）、`Ctrl+B`/`Ctrl+I`/`Ctrl+S`、未保存退出确认、红线节点提示条及字数/行数统计；画布卡片双击 Markdown 块或侧栏点击「宽屏分屏编辑 Markdown」均可直开。
- **公共 `@引用` 光标补全与 CSV 导出**：
  - 新增 [src/utils/refOptions.ts](src/utils/refOptions.ts) 与 [src/components/RefPickerPopover.tsx](src/components/RefPickerPopover.tsx)，支持在文本任意位置输入 `@`（自动忽略邮箱格式）触发候选，键盘 `↑`/`↓` 选择、`Enter` 就地替换光标处 `@query`。
- **块级管理增强**：
  - [src/store/useProjectStore.ts](src/store/useProjectStore.ts) 新增 `moveBlock` / `duplicateBlock`（均为单步 `pushHistory()` 可撤销）；`TableModal` / `MarkdownModal` 保存统一走单步 `pushHistory()`。
  - [src/components/InspectorSubViews.tsx](src/components/InspectorSubViews.tsx) 为所有内容块补充上移/下移/复制按钮；侧栏 Markdown 输入框随行数自适应增高；表格块补充 `N 行 × M 列` 与前 3 列名摘要。
  - [src/components/CanvasNode.tsx](src/components/CanvasNode.tsx) 全面复用 `MarkdownPreview`，显示总行数与双击编辑入口。

### 增强
- **电子表格级 `TableModal` 重构**（[src/components/TableModal.tsx](src/components/TableModal.tsx)）：
  - 支持 `Enter` 下移（末行自动增行）、`Shift+Enter` 上移、`Tab`/`Shift+Tab` 左右移、`↑`/`↓` 换行、`Alt+Enter` 多行长文本编辑弹窗、`Ctrl+S` 保存及未保存关闭确认。
  - Excel / WPS / 飞书 TSV 粘贴升级为支持**「从当前格覆盖」/「追加到末尾」**双模式切换（默认从当前选中格起覆盖并自动扩行扩列）。
  - 新增弹窗内局部撤销/重做栈（`Ctrl+Z` / `Ctrl+Y`，最多 40 步）、`sticky` 表头与序号列、排序升降序箭头、筛选行数计数与清空筛选。
  - 新增行操作（上方插行 / 复制行 / 删除行）、列左移/右移、`number` 列异常值标红与底部统计行（计/和/最小–最大）、第 1 列主键重复/空值提示、红线锁提示条、**导出 CSV**（含 UTF-8 BOM）与 **复制 MD 表格**（复用 `renderMarkdownTable`）。

### 测试
- 新增 [src/__tests__/refAndMarkdown.test.ts](src/__tests__/refAndMarkdown.test.ts)（5 项），Vitest 提升至 **7 文件 / 29 项全通**；`cargo test` **9/9 全通**。

### 变更
- 升级应用与项目数据版本至 `v2.4`（`Cargo.toml` / `package.json` 机器清单记为 `2.4.0`）。
- 同步更新 [docs/PLAN.md](docs/PLAN.md) 换设备交接检查表与 `v2.5+` 分阶段演进计划，完成新设备前端依赖、单测（29/29）、生产构建与浏览器冒烟复核。

## v2.3 (2026-12-22)

### 新增
- **外部 Agent 一键接入提示词卡片**：
  - 在 [src/services/agentBridge.ts](src/services/agentBridge.ts) 新增 `buildAgentConnectPrompt(projectDir)`：已绑定目录时自动填入规范化后的 `<项目目录>\.agent_bridge` 真实路径；未绑定目录时提供 `<你的项目目录>\.agent_bridge` 复用模板。提示词涵盖读取 `PROTOCOL.md`/`state.json`、首次汇报项目概况、`inbox/` 补丁投递、`processed/*.result.json` 回执校验及红线锁/快照保护规则。
  - 在右侧 [src/components/AssistantPanel.tsx](src/components/AssistantPanel.tsx)（「智能助手」分页）顶部新增带状态徽章（`监听中` / `未绑目录` / `已关闭` / `预览模式`）、可展开预览与一键**「复制提示词」**（含 clipboard 降级兜底）的接入卡片，并提供直达「信箱设置」的快捷按钮。
  - 在 [src/components/SettingsModal.tsx](src/components/SettingsModal.tsx) 的「Agent 协作」分页同步嵌入同一份一键复制提示词卡片，并支持通过 `initialTab` 直达对应设置页。

### 修复
- **消除未安装模型误导**：将 [src/services/aiClient.ts](src/services/aiClient.ts) 中 `DEFAULT_AI_SETTINGS.model` 与 `Ollama (本地)` 预设的默认模型名由 `qwen2.5:7b` 改为留空（`''`），并更新 [src/components/AiSettingsModal.tsx](src/components/AiSettingsModal.tsx) 输入占位提示与「智能助手」顶部显示为「未配置内置模型（可选）」，避免未配置内置直连模型时让人误以为软件预装了本地模型。

### 测试
- 新增 [src/__tests__/agentBridge.test.ts](src/__tests__/agentBridge.test.ts)（3 项），Vitest 提升至 **6 文件 / 24 项全通**。

### 变更
- 按逢 10 进 1 规则升级应用与项目数据版本至 `v2.3`（`Cargo.toml` / `package.json` 机器清单记为 `2.3.0`）。

## v2.2 (2026-12-22)

### 新增
- **全局自定义右键菜单**：新增 [src/components/ContextMenu.tsx](src/components/ContextMenu.tsx)，在画布空白处、节点与连线上接管原生右键菜单（输入框内保留系统菜单方便复制粘贴）：
  - 画布空白：在此处速建节点、自动排版、适应视图、新建独立画布。
  - 节点：检查/编辑（自动展开右侧栏）、复制 `@SHORT-ID`、红线锁定/解锁、钉选参考窗、追踪影响链 Trace、**删除节点**。
  - 连线：定位起点/终点、切换连线模板、**删除连线**。
- **明显的删除入口与 `Delete`/`Backspace` 快捷键 + 红线强锁定开关**：
  - [src/hooks/useCanvasShortcuts.ts](src/hooks/useCanvasShortcuts.ts) 新增 `Delete` / `Backspace`（自动跳过文本输入态）并统一走 `pushHistory()` 单步撤销；[src/App.tsx](src/App.tsx) 设置 `deleteKeyCode={null}` 避免绕过保护。
  - [src/components/InspectorPanel.tsx](src/components/InspectorPanel.tsx) 为删除按钮补充醒目「删除」文字标签；[src/components/CanvasNode.tsx](src/components/CanvasNode.tsx) 选中节点右上角同步提供删除图标。
  - 新增 `strictRedlineDelete` 偏好开关（**默认开启**）：开启后已锁定红线节点必须先点锁解锁才能手动删除；关闭后删除时仍会弹出一次确认。
- **左右侧栏可收起/展开**：[src/components/SidebarTree.tsx](src/components/SidebarTree.tsx) 与右侧栏均补充折叠按钮与贴边展开条，支持快捷键 `Ctrl+B` / `Ctrl+\` 并持久化展开状态。
- **崩溃保护与未绑定目录草稿兜底**：
  - 新增 [src/components/ErrorBoundary.tsx](src/components/ErrorBoundary.tsx) 与 [src/utils/errorLog.ts](src/utils/errorLog.ts)（全局捕获 `error` / `unhandledrejection` 并保留最近 30 条记录），崩溃恢复页支持一键导出内存项目紧急备份 JSON、重试渲染或恢复引导示例。
  - 修复 [src/hooks/useAutoSave.ts](src/hooks/useAutoSave.ts) 在桌面端未绑定项目目录时跳过自动保存的问题：改为自动存入本地恢复草稿并在下次启动时自动恢复；同时新增 `beforeunload` 未保存关闭确认。
- **统一全局「设置」弹窗**：顶栏新增齿轮图标与 [src/components/SettingsModal.tsx](src/components/SettingsModal.tsx)（`通用与保护` / `Agent 协作` / `模型服务` / `崩溃与快捷键` 4 大分页）。
- **免鉴权本地目录信箱 Agent 桥接（方案 A）**：
  - Rust 后端 [src-tauri/src/fs_ops.rs](src-tauri/src/fs_ops.rs) 与 [src-tauri/src/lib.rs](src-tauri/src/lib.rs) 新增 `init_agent_bridge` / `write_agent_bridge_state` / `poll_agent_bridge_inbox` / `complete_agent_bridge_command`（严格防路径穿越、原子写入）。
  - 前端新增 [src/services/agentBridge.ts](src/services/agentBridge.ts)（自动生成 `.agent_bridge/PROTOCOL.md`）与 [src/hooks/useAgentBridge.ts](src/hooks/useAgentBridge.ts)（轮询 `inbox/*.json`，执行前自动创建 `.snapshots/agent_before_*.json` 安全快照，走单步撤销并尊重红线锁，结果回执写入 `processed/*.result.json`）。
  - 底部状态栏显示 `Agent 信箱: 开` 与最近同步时间。

### 测试
- Rust 新增 `agent_bridge_mailbox_roundtrip` 单元测试（**9/9 全通**）；Vitest **5 文件 / 21 项全通**；`ego-browser` 实测右键菜单、红线锁定拦截、左右侧栏折叠与全局设置分页全部正常。

### 变更
- 升级应用与项目数据版本至 `v2.2`（`Cargo.toml` / `package.json` 机器清单记为 `2.2.0`）。

## v2.1 (2026-12-22)

### 新增
- **默认内置引导展示项目（可自由编辑/删除）**：新增 [src/templates/showcaseProject.ts](src/templates/showcaseProject.ts)，将战棋策略参考设定整理为随软件发行的默认引导项目（3 张画布 / 17 节点 / 14 连线 / 4 处红线锁 / 2 个跨画布代理与反向引用），移除失效图片占位并连通 `VFX-01`，**首次打开即呈 `0 错误 / 0 警告` 健康状态**。
- 在 [src/components/TopToolbar.tsx](src/components/TopToolbar.tsx)「项目模版...」下拉菜单新增「引导示例：王国与恶魔」，用户可随时删除节点/画布或一键切换为「极简空白画布」（支持 `Ctrl+Z` 撤回）。

### 测试
- 在 [src/__tests__/storeAndTsv.test.ts](src/__tests__/storeAndTsv.test.ts) 新增引导示例零体检问题、切换空白与删画布测试，Vitest 提升至 **5 文件 / 21 项全通**；Rust **8/8 全通**。

### 修复
- 修复 Windows WiX MSI 默认 1252 英文编码页不兼容中文产品名 `节点地图-KOKA` 的打包错误（`LGHT0311`）：在 [src-tauri/tauri.conf.json](src-tauri/tauri.conf.json) 将 `bundle.targets` 切换为 `["nsis"]`，启用简体中文安装器（`SimpChinese`）并显式绑定定制图标 `icons/icon.ico`。
- 调整 [src/templates/showcaseProject.ts](src/templates/showcaseProject.ts) 引导项目节点间距（`FLOW-01` `y: 40`、`UI-01` `y: 600`、`MECH-02` `y: 340`），消除加入提示段落后与下方卡片的重叠。

### 变更
- 升级应用与项目数据版本至 `v2.1`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `2.1.0`）；[`.gitignore`](.gitignore) 新增忽略 `release/` 本地安装包目录。
- **正式发行 `v2.1`**：实测产出 NSIS 安装包 **`2.65 MiB`**（`2,780,896` 字节）与独立主程序 **`8.88 MiB`**（`9,309,184` 字节），已复制至本地 `release/` 并上传至 GitHub Release `v2.1`。

## v2.0 (2026-12-22)

### 修复
- **根治 `dist/` 历史构建堆积问题**：排查发现 Node v24.13.0 在 Windows 中文目录路径下 `fs.rmSync({ recursive: true, force: true })` 会静默跳过删除（同时导致 Vite 6 默认 `emptyOutDir` 失效，堆积 44 个文件 / `8.3 MB`）。新增 [scripts/clean-dist.mjs](scripts/clean-dist.mjs)（基于 `readdirSync` / `unlinkSync` / `rmdirSync`）并在 [package.json](package.json) 挂载为 `prebuild`，同时在 [vite.config.ts](vite.config.ts) 显式声明 `emptyOutDir: true`。干净构建后 `dist/` 降至 **8 文件 / `675 KB`（`0.66 MB`）**，避免打包时误嵌入 `7.6 MB` 废文件。

### 优化与重构
- **Rust 发布包体瘦身配置**：在 [src-tauri/Cargo.toml](src-tauri/Cargo.toml) 新增 `[profile.release]`（`opt-level = "s"`、`lto = true`、`codegen-units = 1`、`strip = true`），不影响 `dev`/`test` 构建速度。
- **拆分属性检查器**：将原 639 行 `src/components/InspectorPanel.tsx` 拆分为 [src/components/InspectorSubViews.tsx](src/components/InspectorSubViews.tsx)（`EdgeInspector`、`PortalNodeInspector`、`InspectorBlockList`）与精简后的 [src/components/InspectorPanel.tsx](src/components/InspectorPanel.tsx)（485 行）。

### 新增
- **跨画布代理反向引用列表（Back-links）**：在 [src/utils/graphAnalysis.ts](src/utils/graphAnalysis.ts) 新增纯函数 `findReferencingPortals`；选中源节点时，右侧检查器展示「被以下画布代理引用（N）」并支持一键跨画布跳转至代理节点；删除仍被代理引用的源节点时弹出失效代理警告提示。

### 测试
- 在 [src/__tests__/graphAnalysis.test.ts](src/__tests__/graphAnalysis.test.ts) 新增 `findReferencingPortals` 单元测试，Vitest 提升至 **5 文件 / 20 项全通**；Rust **8/8 全通**；`ego-browser` 实测 `DATA-03 ↔ PTR-DATA-03` 双向跨画布跳转正常。

### 变更
- 按逢 10 进 1 规则升级应用与项目数据版本至 `v2.0`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `2.0.0`）。

## v1.9 (2026-12-22)

### 优化与重构
- **服务层模块化拆分**：将原 851 行 `src/services/canvasAgent.ts` 拆分为 [src/services/patchParser.ts](src/services/patchParser.ts)（补丁协议、JSON 提取与系统提示词）、[src/services/projectLinter.ts](src/services/projectLinter.ts)（静态体检、上下文序列化与 `TASK_PROMPT` 导出）以及精简后的 [src/services/canvasAgent.ts](src/services/canvasAgent.ts)（380 行，避让落点与事务应用器，保留完整 re-export 兼容）。
- **画布 Hook 抽离与渲染优化**：新增 [src/hooks/useCanvasPaste.ts](src/hooks/useCanvasPaste.ts) 抽离智能剪贴板粘贴逻辑；[src/App.tsx](src/App.tsx) 对 `CanvasNodeContext.Provider` 执行 `useMemo` 并复用模块级 `EMPTY_SET`（消除每次渲染的新对象/集合分配）；[src/components/CanvasNode.tsx](src/components/CanvasNode.tsx) 复用 `matchesPerspective` 与稳定 `EMPTY_EDGES` 引用。
- **共享 Markdown 表格渲染**：在 [src/utils/markdownExporter.ts](src/utils/markdownExporter.ts) 导出 `renderMarkdownTable`（支持 `maxRows` 截断提示），由 `projectLinter.ts` 复用以消除重复转义代码。

### 新增
- **悬空 `@SHORT-ID` 引用体检**：[src/services/projectLinter.ts](src/services/projectLinter.ts) 新增 `broken_ref` 警告规则，自动忽略代码块、行内代码、邮箱及 Godot 等引擎注解（如 `@export` / `@onready`），在 `antagon-vs` 全部 4 份真实文档（30 个拆卡节点）上实测零误报。
- **红线规格锁对助手可见**：`serializeCanvasContext` 新增 `locked=true` 与 `portalTo=<ID>` 标记，`AGENT_SYSTEM_PROMPT` 明确禁止改动锁定节点；`applyCanvasPatch` 新增 `skippedLocked` 统计并在 [src/components/AssistantPanel.tsx](src/components/AssistantPanel.tsx) 反馈跳过数量。
- **流程推演跨画布衔接**：[src/components/ReviewOverlays.tsx](src/components/ReviewOverlays.tsx) 的 `WalkthroughOverlay` 在指向代理节点的出边上展示「跨画布」徽章，抵达代理节点时提供「跨画布跳源节点」按钮直达源画布节点。

### 修复
- **导出安全加固**：[src/utils/markdownExporter.ts](src/utils/markdownExporter.ts) 的 `makeUniqueFileName` 拦截并前缀化 Windows 保留设备名（`CON` / `PRN` / `AUX` / `NUL` / `COM1-9` / `LPT1-9`）；`toMermaidId` 额外规避 `subgraph`/`class`/`click`/`style`/`linkstyle` 保留字；`escapeMermaid` 转义 `|`、`` ` ``、`<`、`>`、`"` 与换行符。

### 测试
- 扩充 [src/__tests__/canvasAgent.test.ts](src/__tests__/canvasAgent.test.ts)（`skippedLocked`、`broken_ref` 正反例、`locked=true` 上下文输出）与 [src/__tests__/markdownSync.test.ts](src/__tests__/markdownSync.test.ts)（Windows 保留文件名、`toMermaidId`、`escapeMermaid` 与表格截断），Vitest 提升至 **5 文件 / 19 项全通**；Rust **8/8 全通**。

### 变更
- 升级应用与项目数据版本至 `v1.9`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `1.9.0`）。

## v1.8 (2026-12-22)

### 修复
- 修复 [src/utils/markdownImporter.ts](src/utils/markdownImporter.ts) 无锚点拆卡时正文关键词干扰标题类型判断及 `【规格 · 待实现】` 被误判为草稿的问题：改为**优先匹配标题关键词再回退正文**，并将 `【规格 · 待实现】`/`【规格 · 目标】` 识别为 `finalized`、`【部分已实现】` 识别为 `in_progress`（`antagon-vs` 的 `03_战斗系统规格.md` 中 `3. 单位状态机`、`5. 技能系统`、`6. AI` 均已精准归类）。

### 新增
- [src/components/GlobalTableView.tsx](src/components/GlobalTableView.tsx) 新增**红线规格角标**、顶部**「仅红线」快捷筛选**、行内一键锁定/解锁按钮，以及 `短 ID` / `节点标题` / `开发状态` / `所属画布` 列头排序。
- 抽离 [src/hooks/useCanvasShortcuts.ts](src/hooks/useCanvasShortcuts.ts) 管理全局快捷键（`Esc`、`Ctrl+K`、`Ctrl+S`、`T`、`Ctrl+Z`、`Ctrl+Y`），进一步精简 `App.tsx`。

### 测试
- 新增 [src/__tests__/storeAndTsv.test.ts](src/__tests__/storeAndTsv.test.ts)（TSV 空列保留、`onConnect` 自环拦截与撤销选中清理），并在 [src/__tests__/markdownSync.test.ts](src/__tests__/markdownSync.test.ts) 补齐标题优先级与状态回归测试（Vitest 共 **5 文件 / 17 项全通**；Rust **8/8 全通**）。

### 变更
- 升级应用与项目数据版本至 `v1.8`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `1.8.0`）。

## v1.7 (2026-12-22)

基于真实 Godot 独立游戏项目（`antagon-vs`，只读基准）端到端实测暴露的 5 项短板完成定向升级：

### 新增
- **存量无锚点 Markdown 智能拆卡导入**：[src/utils/markdownImporter.ts](src/utils/markdownImporter.ts) 新增 `parseMarkdownByHeadings`，当文件不含 `<!-- node:ID -->` 锚点时自动按 `##` 二级标题拆卡并推断节点类型、开发状态（`【已实现】`/`【开发中】`/`【规格】`/`【草案】`）与红线锁；[src/components/CanvasModals.tsx](src/components/CanvasModals.tsx) 预览弹窗新增拆卡提示条。
- **JSON / CSV 表格导入与无损 JSON 导出**：新增 [src/utils/tableDataCodec.ts](src/utils/tableDataCodec.ts)（支持对象数组、键值对象、RFC-4180 CSV、数字列自动识别以及嵌套数组/对象无损往返），[src/components/TableModal.tsx](src/components/TableModal.tsx) 工具栏新增「导入 JSON/CSV」与「导出 JSON」按钮。
- **红线规格锁（`locked`）**：[src/types/schema.ts](src/types/schema.ts) 新增 `locked?: boolean`；卡片顶部展示红色「红线」徽章，[src/components/InspectorPanel.tsx](src/components/InspectorPanel.tsx) 新增锁定/解锁开关；[src/services/canvasAgent.ts](src/services/canvasAgent.ts) `applyCanvasPatch` 拒绝删除或改写被锁定节点；Markdown 与施工任务包同步输出 `Locked: true` 约束。
- **Markdown 卡片内轻格式与可点击 `@引用`**：[src/components/CanvasNode.tsx](src/components/CanvasNode.tsx) 新增安全令牌渲染（无 `dangerouslySetInnerHTML`），支持 `**加粗**`、`` `code` `` 及可跨画布跳转的 `@SHORT-ID` 徽章。
- **`TASK_PROMPT.md` 自动展开代理源与 `@引用` 表**：[src/services/canvasAgent.ts](src/services/canvasAgent.ts) 自动解析 `PTR-*` 代理目标及正文/表格内的 `@ID`，附加最多 12 行示例数据上下文（严格排除图片块）。
- 抽离 [src/utils/clone.ts](src/utils/clone.ts)（`structuredClone` 封装），统一替换 [fsAdapter.ts](src/adapters/fsAdapter.ts)、[canvasAgent.ts](src/services/canvasAgent.ts)、[templateStore.ts](src/services/templateStore.ts) 中剩余的 `JSON.parse(JSON.stringify)`。

### 修复
- 优化 [src/services/canvasAgent.ts](src/services/canvasAgent.ts) `findFreeNodePosition` 引入 `estimateNodeHeight` 动态高度估算，缓解多块大卡片纵向挤碰。
- 修复 [src/components/GlobalTableView.tsx](src/components/GlobalTableView.tsx) 中 `PTR-DATA-03` 等长代理短 ID 折成两行的问题（`w-32 whitespace-nowrap`）。

### 测试
- 新增 [src/__tests__/tableDataCodec.test.ts](src/__tests__/tableDataCodec.test.ts)，并扩充 `canvasAgent.test.ts` 与 `markdownSync.test.ts`（Vitest 共 **4 文件 / 13 项全通**）；Rust **8/8 全通**。

### 变更
- 升级应用与项目数据版本至 `v1.7`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `1.7.0`）。

## v1.6 (2026-12-22)

### 优化与重构
- **Rust 后端模块化与连接池复用**：将原 999 行 `lib.rs` 拆分为 [src-tauri/src/fs_ops.rs](src-tauri/src/fs_ops.rs)（路径安全、原子读写、资产/导出/快照）、[src-tauri/src/ai_proxy.rs](src-tauri/src/ai_proxy.rs)（模型代理、SSE 解析与流生命周期）和精简后的 [src-tauri/src/lib.rs](src-tauri/src/lib.rs)（244 行）；通过 Tauri `AiRuntimeState` 托管单例复用 `reqwest::Client` 连接池，不再每次请求重建客户端。
- **后端真正中止 SSE 流**：新增 `cancel_ai_stream` 命令与 `StreamRegistrationGuard`（`Drop` 自动清理请求登记），前端点击「停止」时桌面端会立即中断后端拉流。
- **前端模块化与克隆优化**：抽离 [src/hooks/useAutoSave.ts](src/hooks/useAutoSave.ts)（`App.tsx` 瘦身至 1100 行）；[src/store/useProjectStore.ts](src/store/useProjectStore.ts) 撤销栈快照改用 `structuredClone`（带 JSON 回退）。
- **收紧桌面端 CSP**：[src-tauri/tauri.conf.json](src-tauri/tauri.conf.json) 将生产环境 `connect-src` 收紧为 `'self' ipc: http://ipc.localhost`，并单独配置 `devCsp` 放行本地 Vite HMR。

### 新增
- 接入 **Vitest** 前端单元测试（`npm test`），首批覆盖 3 个核心模块共 7 项测试：[src/__tests__/canvasAgent.test.ts](src/__tests__/canvasAgent.test.ts)、[src/__tests__/markdownSync.test.ts](src/__tests__/markdownSync.test.ts)、[src/__tests__/graphAnalysis.test.ts](src/__tests__/graphAnalysis.test.ts)。
- Rust 单元测试新增 `stream_cancel_flag_lifecycle`（共 8 项全通）。

### 修复
- 修复 [src/services/canvasAgent.ts](src/services/canvasAgent.ts) `create_nodes` 未指定 `auto_layout` 时新节点可能叠放在已有节点下方的问题（新增 `findFreeNodePosition` 矩形避让落点算法）。
- 修复 [src/components/GlobalTableView.tsx](src/components/GlobalTableView.tsx) 窄列宽下「节点标题」截断的问题，同时保证「类型」列完整显示。
- 拉宽 [src/templates/starterTemplates.ts](src/templates/starterTemplates.ts) 初始骨架节点水平间距，消除连线标签被节点边框挤压的问题，并刷新 [README.md](README.md) 预览图。

### 变更
- 升级应用与项目数据版本至 `v1.6`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `1.6.0`）。

## v1.5 (2026-12-22)

### 新增
- 新增 **SSE 流式对话输出**：
  - Rust 后端（[src-tauri/src/lib.rs](src-tauri/src/lib.rs)）启用 `reqwest` `stream` 特性并引入 `futures-util`，新增 `ai_chat_completion_stream` 命令（基于 Tauri v2 `Channel` 推送增量 delta），采用字节行缓冲避免多字节中文 UTF-8 跨分片乱码，并在服务端忽略 `stream: true` 返回普通 JSON 时自动回退；配套新增 `parse_sse_delta_handles_data_done_and_comments` 单元测试（共 7 项全通）。
  - 前端客户端（[src/services/aiClient.ts](src/services/aiClient.ts)）新增 `requestChatCompletionStream`（桌面端走 `Channel`，浏览器预览端走 `fetch` + `ReadableStream` + `AbortSignal`）；[src/components/AssistantPanel.tsx](src/components/AssistantPanel.tsx) 新增实时流式气泡、脉冲光标、自动滚底与「停止」按钮。
- 新增**节流自动保存与状态显示**：[src/App.tsx](src/App.tsx) 在初始化加载完成后监听 `dirty` 状态，变动 1.5 秒后静默落盘（桌面端仅在已绑定项目目录时写入 `project.json`，预览端写入 `localStorage`）；[src/components/ReviewOverlays.tsx](src/components/ReviewOverlays.tsx) 底部状态栏新增可点击的「自动保存: 开/关」开关及最近保存时间显示。

### 修复
- 修复 [src/store/useProjectStore.ts](src/store/useProjectStore.ts) `onNodesChange` / `onEdgesChange` 在仅选中或初始尺寸测量（`select` / `dimensions`）时误标记 `dirty: true` 导致启动即出现「未保存」徽章的问题。
- 修复窄屏（`1024×680`）同时开启分屏对照与流程推演时 `WalkthroughOverlay` 遮挡右侧检查器底边与底部控件的问题（改为画布容器内 `absolute bottom-3` 锚定，并收紧分屏与检查器窄屏宽度：`SplitCanvasPane` `w-52 xl:w-60`，右侧栏 `w-64 xl:w-80`）。

### 优化
- 在 [vite.config.ts](vite.config.ts) 配置 Vite 6 函数式 `manualChunks`，将 `react` / `zustand`、`@xyflow` / `@dagrejs`、`lucide-react` 独立拆包，消除构建体积 >500 kB 警告（`index` 主包降至 `174.87 kB`）。

### 变更
- 升级应用与项目数据版本至 `v1.5`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `1.5.0`）。

### 文档
- 美化 [README.md](README.md)：新增居中品牌图标、版本与技术栈徽章、Mermaid 架构图、功能/快捷键/路线图表格，并补充 `docs/assets/preview-canvas.png` 与 `docs/assets/preview-table.png` 实拍预览图。

## v1.4 (2026-12-22)

### 修复（全面项目审查）
- 修复 [src/adapters/fsAdapter.ts](src/adapters/fsAdapter.ts) 保存 `project.json` 时 `startsWith('asset')` 无法匹配 Windows WebView2 `http://asset.localhost/...` 导致临时 URL 残留的问题。
- 修复 [src/components/CanvasNode.tsx](src/components/CanvasNode.tsx) 代理节点内表格/图片块仍尝试编辑代理自身空 ID 的问题（改为只读镜像 + 一键跳源节点编辑）。
- 修复 [src/utils/markdownImporter.ts](src/utils/markdownImporter.ts) 未识别 `PortalTo` 段落可能误覆写代理节点的问题。
- 修复 [src/components/TableModal.tsx](src/components/TableModal.tsx) 弹窗外层粘贴拦截标题/筛选/`@引用` 搜索框内文本的问题。
- 修复 [src/components/CanvasNode.tsx](src/components/CanvasNode.tsx) `@引用` 渲染正则仅匹配首个引用且易误判邮箱的问题，现支持单元格内多个独立 `@ID` / `@ID:ROW` 点击跳转。
- 修复 [src/store/useProjectStore.ts](src/store/useProjectStore.ts) 自环连线拦截、`undo`/`redo` 后失效选中态清理，以及节点类型/状态切换补齐撤销快照。
- 修复 [src/components/SidebarTree.tsx](src/components/SidebarTree.tsx) 画布重命名输入框不支持 `Escape` 取消的问题。
- 修复 [src-tauri/src/lib.rs](src-tauri/src/lib.rs) 未过滤 Windows 保留设备名（`CON`/`PRN`/`AUX`/`NUL`/`COM1-9`/`LPT1-9`）的问题，并将测试临时目录前缀统一为 `koka_nodemap_test_`。
- 增强 [src/services/canvasAgent.ts](src/services/canvasAgent.ts) `lintProject` 新增失效代理节点（`broken_portal`）检测，并禁止补丁引擎直接改写代理节点壳。

### 新增
- 新增**多视角滤镜**（`全部` / `流程视角` / `UI 视角` / `数值视角`），非目标节点与连线自动半透明淡化（[src/utils/graphAnalysis.ts](src/utils/graphAnalysis.ts)、[src/components/ReviewOverlays.tsx](src/components/ReviewOverlays.tsx)）。
- 新增**上下游影响链高亮 Trace**：选中节点按 `T` 或点击按钮，BFS 高亮全部上游祖先（青色）、下游后代（琥珀色）与动态连线路径。
- 新增**悬浮钉选参考窗（Pin）**与**双画布对比分屏**，跨画布编辑时可实时对照参考节点内容。
- 新增**流程步进推演模式（Walkthrough）**：沿出边分支按钮模拟玩家动线，支持路径面包屑与回退。
- 新增**底部状态栏实时结构体检（Linter）**：常驻显示画布/节点/连线计数及错误/警告徽章，点击展开并可一键定位问题节点。
- 拆分 [src/components/CanvasModals.tsx](src/components/CanvasModals.tsx)，瘦身主文件 [src/App.tsx](src/App.tsx)。
- 优化窄屏分屏布局响应宽度，并固定推演面板与 `whitespace-nowrap` 防止重叠或折行。

### 变更
- 升级应用与项目数据版本至 `v1.4`（`Cargo.toml` / `package.json` 机器清单因工具链 SemVer 限制记为 `1.4.0`）。

### 文档
- 在 [README.md](README.md) 与 [docs/PLAN.md](docs/PLAN.md) 补充换设备接手清单、仓库外本地配置迁移说明（`settings.json`、`ai_settings.json`、`custom_templates.json` 与项目目录）及待验收事项；复核 `1024×680` / `1280×720` 窄屏工具栏与推演面板布局（代码与版本标签保持 `v1.4` 不变）。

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
