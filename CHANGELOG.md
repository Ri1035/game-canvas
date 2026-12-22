# 更新日志 (CHANGELOG)

版本号严格采用两段格式（逢 10 进 1）：`v1.0` → `v1.1` → … → `v1.9` → `v2.0`。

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
