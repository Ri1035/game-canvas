# 项目审查记录（AUDIT）

> 本文档用于分阶段审查与修复，并支持随时换模型/换人接手。
> **接手规则**：先读本文件「当前进度」与「待办清单」，从第一个未勾选项继续；每完成一项立即勾选并补充「修复记录」，阶段结束时跑完整回归并提交。

## 当前进度

- 审查基线：`v2.9`（提交 `63a8753`）
- 当前阶段：**✅ 全部四个阶段已完成并实机复核通过**
- 最终验证基线（2026-12-23）：
  - `npm test`：Vitest **10 文件 / 49 项全通**
  - `npm run build`：`clean-dist` + `tsc` + Vite 6 分包 **0 错误 / 0 警告**
  - `cargo test --manifest-path src-tauri/Cargo.toml`：**17 / 17 全通**
  - `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`：**0 错误 / 0 警告**
  - `npm run tauri:build` + 实机重装截屏复核：NSIS 安装包 `2.91 MiB` / 便携版 `9.35 MiB`，生产 CSP `script-src 'self'` 渲染正常零白屏
- 回归命令（每阶段结束必须全部通过）：

```powershell
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

## 阶段划分

| 阶段 | 范围 | 状态 |
| --- | --- | --- |
| 一 | Rust 后端安全边界、原子写入、数据防丢失（加载失败覆盖、退出落盘） | ✅ 已完成并实机复核 |
| 二 | Agent 桥接、AI 代理、补丁引擎（`canvasAgent` / `patchParser` / `useAgentBridge` / `ai_proxy`） | ✅ 已完成 |
| 三 | 前端状态与交互（`useProjectStore` 撤销栈、`App.tsx`、导入导出一致性、组件健壮性） | ✅ 已完成 |
| 四 | 工程质量回归、打包实机复核（含 A1-7 CSP）、文档同步与提交 | ✅ 已完成 |

## 阶段一：发现清单

| 编号 | 级别 | 位置 | 问题 | 状态 |
| --- | --- | --- | --- | --- |
| A1-1 | 高 | `src/App.tsx` 初始加载 / `handleSelectFolder` | `project.json` 读取或解析失败时仍绑定该目录，随后自动保存会用默认展示项目**覆盖原文件**；打开目录时若文件存在但 `canvases` 为空也会被直接覆盖；未绑定时「保存」选中已有项目的目录会无提示覆盖 | ✅ 已修复 |
| A1-2 | 高 | `src-tauri/src/lib.rs` 托盘「完全退出」/ 关闭窗口退出 | 直接 `app.exit(0)`，1.5 秒节流窗口内的未保存改动会丢失 | ✅ 已修复 |
| A1-3 | 中 | `src-tauri/src/fs_ops.rs` `atomic_write_bytes` | 回退分支先删目标文件，若二次 `rename` 失败会同时删除临时文件，导致**新旧数据全部丢失**；同毫秒临时文件名可能冲突 | ✅ 已修复 |
| A1-4 | 中 | `src-tauri/src/lib.rs` 全部 `dir_path` 命令 | 后端信任前端传入的任意目录（可写任意目录的 `project.json`、导出、快照，并把任意目录加入 asset 访问范围）；应仅允许经目录选择框或上次记忆目录授权过的路径 | ✅ 已修复 |
| A1-5 | 中 | `write_project` | 无上一版本备份，一次错误写入不可回退 | ✅ 已修复 |
| A1-6 | 低 | `poll_agent_bridge_inbox_dir` | 信箱文件无大小上限，超大文件会整块读入内存并传给前端 | ✅ 已修复 |
| A1-7 | 低 | `tauri.conf.json` 生产 CSP | `script-src` 含 `'unsafe-inline'`，生产包无内联脚本，可收紧 | ✅ 已修复并实机复核通过 |

已确认无问题：`npm audit --omit=dev` 0 漏洞；路径穿越防护（`resolve_safe_relative` / `sanitize_filename`）有单测覆盖；capabilities 仅 `core:default` + `dialog:allow-open`，权限面很小；API Key 独立存放于 `ai_settings.json`。

## 阶段二：发现清单（Agent 桥接、AI 代理与补丁引擎）

| 编号 | 级别 | 位置 | 问题 | 状态 |
| --- | --- | --- | --- | --- |
| A2-1 | 高 | `src/services/patchParser.ts` / `canvasAgent.ts` | 外部补丁缺乏类型与体量清洗（非数组、NaN/Infinity 坐标、超大表格等）；删除分组框未先解散导致子节点残留无效 `parentId`；更新分组框可能破坏其结构；允许建连线到分组框；删除节点后未清理被删的 `selectedNodeId` / `selectedEdgeId` 且未保证 `sortNodesParentsFirst` | ✅ 已修复 |
| A2-2 | 高 | `src-tauri/src/fs_ops.rs` / `src/hooks/useAgentBridge.ts` | 信箱文件写入一半时可能被读成残缺 JSON 归档报错；`complete_agent_bridge_cmd` 原来吞掉归档错误可能死循环重放；`handledRef` 在切换 `projectDir` 后未清空会导致新目录同名指令被跳过；轮询异步缺 `cancelled` 守卫 | ✅ 已修复 |
| A2-3 | 高 | `src-tauri/src/ai_proxy.rs` | `stream_client` 缺单帧读超时，且 `cancel_stream` 仅改标志位，**无法打断阻塞中的 `req.send()` / `stream.next()`**（上游挂起时点「停止」后端仍卡死）；`line_buf` 无单行上限；`ai_list_models` 错误体未截断；`is_loopback_url` 未兼容 `?`/`#` | ✅ 已修复 |
| A2-4 | 中 | `src/components/AssistantPanel.tsx` | 点击「停止」后立即重发新请求时，上一条旧请求的 `finally` 会清空新请求的 `abortRef` / `activeRequestIdRef`；面板卸载未取消活跃流 | ✅ 已修复 |
| A2-5 | 低 | `src/services/agentBridge.ts` | 协议文档与接入提示词写的回执路径（`processed/<同名>.result.json`）及字段名（`lintIssues`）与实际落盘（`processed/<时间戳>__<同名>.result.json`、`lintCount`）不一致，容易误导外部 Agent | ✅ 已修复 |

## 阶段三：发现清单（前端状态仓库、导入导出与交互）

| 编号 | 级别 | 位置 | 问题 | 状态 |
| --- | --- | --- | --- | --- |
| A3-1 | 高 | `src/utils/markdownImporter.ts` | 元数据正则遗漏 `v2.8` 新增的 `Group` 键，导致导出带分组节点再反向导入时，`- **Group**`/`Canvas`/`Inputs`/`Outputs` 泄漏到正文 Markdown 块中；多文件无锚点导入时各文件独立从 `IMP-*-01` 编号导致后文件静默覆盖前文件；`applyMarkdownImport` 未跳过分组框/代理节点且未维护 `sortNodesParentsFirst` | ✅ 已修复 |
| A3-2 | 高 | `src/store/useProjectStore.ts` | `loadProjectData` 未校验失效 `activeCanvasId`；`onNodesChange` 移除分组框时直接删节点导致子节点残留悬挂 `parentId`；`onConnect` 与 `createPortalNode` 未拦截分组框（且 `createPortalNode` 允许代理套娃代理）；`deleteNode` 未清理级联删除连线的 `selectedEdgeId`；`renameCanvas` 允许空白画布名且缺少 `pushHistory()` | ✅ 已修复 |
| A3-3 | 中 | `src/utils/markdownExporter.ts` | Mermaid `subgraph` 的分组 ID 未并入 `usedMermaidIds` 去重，分组短 ID 与业务节点冲突时生成非法 Mermaid 语法 | ✅ 已修复 |
| A3-4 | 中 | `src/hooks/useCanvasShortcuts.ts` / `useCanvasPaste.ts` / `App.tsx` | 打开 `TableModal`/`MarkdownModal` 等模态弹窗时未屏蔽主画布 `Ctrl+S`/`Ctrl+Z`/`Delete`/`T` 等全局快捷键，导致弹窗内保存或撤销同时触发主画布动作；`isEditingText` 未覆盖 `SELECT` 与嵌套 `[contenteditable="true"]`；`canSmartPaste` 漏掉 `markdownModalState`/`confirmState`/`edgeQuickEdit` | ✅ 已修复 |
| A3-5 | 低 | `src/App.tsx` | `handleSaveProject` 覆盖已有项目确认使用浏览器原生 `window.confirm` 与 `<ConfirmDialog />` 不统一；组件卸载未清理 `toastTimerRef` | ✅ 已修复 |

> 架构技术债跟进（已在 `v3.0` 完成落地）：`src/App.tsx` 已从 ~2175 行模块化拆解瘦身至 ~1045 行，独立抽离 `src/hooks/useProjectIO.ts`、`src/hooks/useCommandPaletteActions.ts`、`src/components/CanvasQuickPopovers.tsx`、`src/components/MultiSelectToolbar.tsx` 与 `src/components/TableEngineSyncBar.tsx`，并清除了 `App.tsx` 中全部残留原生 `window.confirm`。

## 修复记录

### 阶段一（2026-12-23）

- **A1-1**：`fsAdapter.ts` 新增 `isUsableProject()` 结构校验；`App.tsx` 初始加载与「打开目录」改为**先读取、校验通过后再绑定**，读取失败/结构异常时不绑定目录并提示；未绑定时「保存」选中已有项目的目录会弹窗确认覆盖。单测 `src/__tests__/fsSafety.test.ts`。
- **A1-2**：`lib.rs` 新增 `request_graceful_quit()`：托盘「完全退出」与关闭到托盘关闭时的窗口关闭，先向前端发 `app-quit-requested`；`useAutoSave.ts` 监听后先 `persistNow()` 落盘再调用 `quit_app`，后端 4 秒兜底强制退出。
- **A1-3**：`atomic_write_bytes` 临时名加入进程内自增计数；`rename` 失败时等待 60ms 重试一次，仍失败则保留原文件并报错，不再先删目标。
- **A1-4**：`fs_ops.rs` 新增 `AuthorizedDirs` 白名单（`canonicalize` 比对），仅 `select_project_directory` 与 `get_last_project_dir` 会登记目录；`read_project`/`write_project`/`save_asset`/`resolve_asset_path`/`export_files`/快照/Agent 信箱等 12 个命令全部先 `auth.ensure()`。`write_project` 不再自动创建任意目录。单测 `authorized_dirs_only_allow_registered_paths`。
- **A1-5**：新增 `write_project_with_backup()`，写入前把内容不同的上一版备份为 `project.json.bak`。单测 `project_write_keeps_previous_backup`。
- **A1-6**：信箱跳过大于 2 MiB 的文件。单测 `agent_inbox_skips_oversized_files`。
- **A1-7**：生产 CSP `script-src` 收紧为 `'self'`（`devCsp` 不变）。**下次打包后需实机确认界面正常加载**；若白屏，回退该行即可。

> 行为变化提示：关闭「关闭到托盘」后点窗口 × 会先保存再退出（最多等待 4 秒）。

### 阶段二（2026-12-23）

- **A2-1**：`patchParser.ts` 新增 `sanitizePatch()` 对补丁数组条数、文本长度、有限坐标、表格尺寸与单元格字符串化做统一清洗；`canvasAgent.ts` 入口强制走 `sanitizePatch()`，删除分组框先调用 `ungroupAndRemoveGroup()` 保留子节点绝对坐标，更新分组框仅允许改名，`create_edges` 拒绝分组框端点，落盘前统一 `sortNodesParentsFirst()` 并清理已删除的 `selectedNodeId` / `selectedEdgeId`。新增单测于 `src/__tests__/canvasAgent.test.ts`。
- **A2-2**：`fs_ops.rs` 抽离 `poll_agent_bridge_inbox_dir_with_settle()`（生产默认 800ms 稳定窗口防半截文件，并修复 `complete_agent_bridge_cmd` 归档错误显式返回）；`useAgentBridge.ts` 维护 `handledRef` 并在切换 `projectDir` / 开关变化时清空，同时给轮询异步增加 `cancelled` 守卫。
- **A2-3**：`ai_proxy.rs` 新增零依赖 `CancelSignal`（`AtomicBool` + `futures_util::task::AtomicWaker`）与 `race_cancel()`，配合 `stream_client` 60 秒 `read_timeout`，点「停止」可在毫秒级立刻打断阻塞中的 HTTP/SSE 连接；增加 `MAX_SSE_LINE_BYTES = 2 MiB` 防单行 OOM；`ai_list_models` 错误体截断至 400 字符；`is_loopback_url` 支持 `?`/`#`。新增真实挂起中断集成测试 `integration_sse_stream_cancel_interrupts_stalled_server`。
- **A2-4**：`AssistantPanel.tsx` 在 `finally` 核对 `activeRequestIdRef.current === requestId` 防竞态，并在卸载时自动中止活跃流。
- **A2-5**：修正 `agentBridge.ts` 与 `agentBridge.test.ts` 中的回执路径说明（`*__<同名>.result.json`）与字段名（`lintCount`）。

### 阶段三（2026-12-23）

- **A3-1**：`markdownImporter.ts` 元数据正则补入 `Group`；`buildMarkdownImportPlan` 跨多文件并结合项目已有 `IMP-*` 编号共享递增计数器避免无锚点多选导入覆盖丢节点；`applyMarkdownImport` 跳过 `isGroupNode` 与 `portalTarget` 并在追加后 `sortNodesParentsFirst()`。新增回归单测于 `src/__tests__/markdownSync.test.ts`。
- **A3-2**：`useProjectStore.ts` 的 `loadProjectData` 自动兜底无效 `activeCanvasId`；`onNodesChange` 移除分组框前自动 `ungroupAndRemoveGroup()`、级联清理连线与选中态并保持父先于子顺序；`onConnect` 拒绝分组端点；`createPortalNode` 禁止代理分组框并自动穿透已有代理防止套娃；`deleteNode` 清理失效 `selectedEdgeId`；`renameCanvas` 过滤空名并支持单步撤销。新增回归单测于 `src/__tests__/storeAndTsv.test.ts`。
- **A3-3**：`markdownExporter.ts` 将 Mermaid `subgraph` 的 `gid` 纳入 `usedMermaidIds` 去重。
- **A3-4**：`useCanvasShortcuts.ts` 新增 `modalOpen` / `editorModalOpen` 守卫与 `SELECT` / `[contenteditable="true"]` 识别；`useCanvasPaste.ts` 同步补强输入态判断；`App.tsx` `canSmartPaste` 统一复用 `!anyModalOpen && !edgeQuickEdit`。
- **A3-5**：`App.tsx` `handleSaveProject` 覆盖已有目录确认统一改为 `<ConfirmDialog />`，并补齐卸载清理 `toastTimerRef`。

### 阶段四（2026-12-23）

- 执行全量 `npm test`（10 文件 / 49 项）、`npm run build`（0 警告）、`cargo test`（17/17）与 `cargo clippy --all-targets -- -D warnings`（0 警告）回归。
- 执行 `npm run tauri:build` 重新打包并静默卸载/重装桌面端，抓取主窗口实机截图复核 **A1-7** 生产 CSP（`script-src 'self'`）渲染完全正常、无白屏，同步更新本地 `节点地图/` 安装包（NSIS `2.91 MiB` / 便携版 `9.35 MiB`）。
- 同步更新 `CHANGELOG.md` 并推送至 `origin/main`（未修改已发布的 `v2.9` 标签，保留 `v3.0` 用于下一里程碑）。
