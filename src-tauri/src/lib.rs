mod ai_proxy;
mod fs_ops;

use ai_proxy::{
    ai_chat_completion, ai_chat_completion_stream, ai_list_models, cancel_ai_stream,
    AiRuntimeState, AiSettings,
};
use fs_ops::{
    allow_project_scope, atomic_write_text, complete_agent_bridge_cmd, config_file_path,
    format_engine_binding_path, infer_project_name_from_dir, init_agent_bridge_dir,
    list_snapshots_in_dir, load_settings, open_directory_in_explorer,
    poll_agent_bridge_inbox_dir, record_authorized_engine_file, record_recent_project_with_name,
    remove_recent_project_from_list, resolve_safe_relative, save_close_to_tray, save_last_dir,
    save_settings, upsert_recent_project_list, write_agent_bridge_state_file, write_asset_to_dir,
    write_engine_table_with_backup, write_exports_to_dir, write_project_with_backup,
    write_snapshot_to_dir, AgentBridgeCommand, AuthorizedDirs, ExportResult, ImportedMarkdownFile,
    PickedEngineTableFile, RecentProjectEntry, SaveAssetResult, SnapshotEntry, AI_SETTINGS_FILE,
    CUSTOM_TEMPLATES_FILE, MAX_RECENT_PROJECTS, PROJECT_FILE, SNAPSHOTS_DIR,
};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;

struct TrayRuntimeState {
    close_to_tray: AtomicBool,
    tray_toggle_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
}

impl TrayRuntimeState {
    fn new() -> Self {
        Self {
            close_to_tray: AtomicBool::new(true),
            tray_toggle_item: Mutex::new(None),
        }
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// 通知前端先把未保存改动落盘再调用 quit_app；前端无响应时 4 秒后强制退出。
fn request_graceful_quit(app: &AppHandle) {
    if app.emit("app-quit-requested", ()).is_err() {
        app.exit(0);
        return;
    }
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(4));
        handle.exit(0);
    });
}

#[tauri::command]
async fn select_project_directory(
    app: AppHandle,
    auth: State<'_, AuthorizedDirs>,
) -> Result<Option<String>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("选择游戏设定画布项目目录")
        .pick_folder(move |folder| {
            let _ = tx.send(folder.map(|f| f.to_string()));
        });
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .map_err(|e| format!("打开目录选择框失败: {e}"))?;

    if let Some(ref dir) = picked {
        let path = PathBuf::from(dir);
        if path.exists() {
            auth.authorize(&path);
            allow_project_scope(&app, &path)?;
            save_last_dir(&app, dir);
        }
    }
    Ok(picked)
}

#[tauri::command]
fn get_last_project_dir(app: AppHandle, auth: State<'_, AuthorizedDirs>) -> Option<String> {
    let dir = load_settings(&app).last_project_dir?;
    let path = PathBuf::from(&dir);
    if path.is_dir() {
        auth.authorize(&path);
        let _ = allow_project_scope(&app, &path);
        Some(dir)
    } else {
        None
    }
}

#[tauri::command]
fn read_project(
    app: AppHandle,
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
) -> Result<Option<String>, String> {
    let dir = auth.ensure(&dir_path)?;
    if !dir.is_dir() {
        return Ok(None);
    }
    allow_project_scope(&app, &dir)?;
    save_last_dir(&app, &dir_path);
    let file = dir.join(PROJECT_FILE);
    if !file.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&file).map_err(|e| format!("读取 project.json 失败: {e}"))?;
    Ok(Some(content))
}

#[tauri::command]
fn write_project(
    app: AppHandle,
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    json_string: String,
) -> Result<String, String> {
    let dir = auth.ensure(&dir_path)?;
    let file = write_project_with_backup(&dir, &json_string)?;
    allow_project_scope(&app, &dir)?;
    let parsed_name = serde_json::from_str::<serde_json::Value>(&json_string)
        .ok()
        .and_then(|v| v.get("name").and_then(|n| n.as_str()).map(ToOwned::to_owned));
    record_recent_project_with_name(&app, &dir_path, parsed_name.as_deref());
    Ok(file.to_string_lossy().to_string())
}

#[tauri::command]
fn get_recent_projects(
    app: AppHandle,
    auth: State<'_, AuthorizedDirs>,
) -> Vec<RecentProjectEntry> {
    let mut settings = load_settings(&app);
    if let Some(ref last) = settings.last_project_dir.clone() {
        let last_path = PathBuf::from(last);
        if last_path.is_dir() && settings.recent_projects.is_empty() {
            let name = infer_project_name_from_dir(&last_path);
            upsert_recent_project_list(
                &mut settings.recent_projects,
                last,
                &name,
                fs_ops::unix_ms_now(),
                MAX_RECENT_PROJECTS,
            );
            let _ = save_settings(&app, &settings);
        }
    }

    let mut valid = Vec::new();
    for mut item in settings.recent_projects {
        let p = PathBuf::from(&item.path);
        if p.is_dir() {
            auth.authorize(&p);
            if item.name.trim().is_empty() {
                item.name = infer_project_name_from_dir(&p);
            }
            valid.push(item);
        }
    }
    valid
}

#[tauri::command]
fn remove_recent_project(
    app: AppHandle,
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
) -> Result<Vec<RecentProjectEntry>, String> {
    let mut settings = load_settings(&app);
    remove_recent_project_from_list(&mut settings.recent_projects, &dir_path);
    save_settings(&app, &settings)?;
    Ok(get_recent_projects(app, auth))
}

#[tauri::command]
fn open_in_explorer(
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    sub_dir: Option<String>,
) -> Result<String, String> {
    let base = auth.ensure(&dir_path)?;
    open_directory_in_explorer(&base, sub_dir.as_deref())
}

#[tauri::command]
async fn pick_engine_table_file(
    app: AppHandle,
    auth: State<'_, AuthorizedDirs>,
    project_dir: Option<String>,
) -> Result<Option<PickedEngineTableFile>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    let mut picker = app
        .dialog()
        .file()
        .set_title("选择要绑定同步的游戏数据表 (.json / .csv)")
        .add_filter("游戏数据表 (JSON / CSV)", &["json", "csv"]);
    if let Some(ref dir) = project_dir {
        let p = PathBuf::from(dir);
        if p.is_dir() {
            picker = picker.set_directory(p);
        }
    }
    picker.pick_file(move |file| {
        let _ = tx.send(file.and_then(|f| f.into_path().ok()));
    });

    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .map_err(|e| format!("打开数据表文件选择器失败: {e}"))?;

    let Some(path) = picked else {
        return Ok(None);
    };
    auth.authorize_engine_file(&path)?;
    record_authorized_engine_file(&app, &path);

    let content =
        fs::read_to_string(&path).map_err(|e| format!("读取数据表文件失败 ({}): {e}", path.display()))?;
    let format = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .filter(|s| s == "csv")
        .unwrap_or_else(|| "json".to_string());
    let binding_path = format_engine_binding_path(project_dir.as_deref(), &path);
    let display_path = path.to_string_lossy().to_string();

    Ok(Some(PickedEngineTableFile {
        binding_path,
        display_path,
        format,
        content,
    }))
}

#[tauri::command]
fn read_engine_table_file(
    auth: State<'_, AuthorizedDirs>,
    project_dir: Option<String>,
    binding_path: String,
) -> Result<String, String> {
    let target = auth.resolve_engine_table_path(project_dir.as_deref(), &binding_path)?;
    fs::read_to_string(&target)
        .map_err(|e| format!("读取绑定数据表失败 ({}): {e}", target.display()))
}

#[tauri::command]
fn write_engine_table_file(
    auth: State<'_, AuthorizedDirs>,
    project_dir: Option<String>,
    binding_path: String,
    content: String,
) -> Result<String, String> {
    let target = auth.resolve_engine_table_path(project_dir.as_deref(), &binding_path)?;
    let written = write_engine_table_with_backup(&target, &content)?;
    Ok(written.to_string_lossy().to_string())
}

#[tauri::command]
fn save_asset(
    app: AppHandle,
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    filename: String,
    base64_data: String,
) -> Result<SaveAssetResult, String> {
    let dir = auth.ensure(&dir_path)?;
    let (asset_path, full_path) = write_asset_to_dir(&dir, &filename, &base64_data)?;
    allow_project_scope(&app, &dir)?;
    Ok(SaveAssetResult {
        asset_path,
        full_path: full_path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn resolve_asset_path(
    app: AppHandle,
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    asset_path: String,
) -> Result<Option<String>, String> {
    let dir = auth.ensure(&dir_path)?;
    if !dir.is_dir() {
        return Ok(None);
    }
    let target = resolve_safe_relative(&dir, &asset_path)?;
    if !target.is_file() {
        return Ok(None);
    }
    allow_project_scope(&app, &dir)?;
    Ok(Some(target.to_string_lossy().to_string()))
}

#[tauri::command]
fn export_files(
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    files_map: HashMap<String, String>,
) -> Result<ExportResult, String> {
    let dir = auth.ensure(&dir_path)?;
    write_exports_to_dir(&dir, &files_map)
}

#[tauri::command]
fn save_snapshot(
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    label: String,
    json_string: String,
) -> Result<SnapshotEntry, String> {
    let dir = auth.ensure(&dir_path)?;
    write_snapshot_to_dir(&dir, &label, &json_string)
}

#[tauri::command]
fn list_snapshots(
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
) -> Result<Vec<SnapshotEntry>, String> {
    let dir = auth.ensure(&dir_path)?;
    list_snapshots_in_dir(&dir)
}

#[tauri::command]
fn read_snapshot(
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    file_name: String,
) -> Result<String, String> {
    let snap_dir = auth.ensure(&dir_path)?.join(SNAPSHOTS_DIR);
    let target = resolve_safe_relative(&snap_dir, &file_name)?;
    fs::read_to_string(&target).map_err(|e| format!("读取快照失败: {e}"))
}

#[tauri::command]
fn load_ai_settings(app: AppHandle) -> AiSettings {
    let Ok(path) = config_file_path(&app, AI_SETTINGS_FILE) else {
        return AiSettings::default();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<AiSettings>(&s).ok())
        .unwrap_or_default()
}

#[tauri::command]
fn save_ai_settings(app: AppHandle, settings: AiSettings) -> Result<(), String> {
    let path = config_file_path(&app, AI_SETTINGS_FILE)?;
    let json =
        serde_json::to_string_pretty(&settings).map_err(|e| format!("序列化模型配置失败: {e}"))?;
    atomic_write_text(&path, &json)
}

#[tauri::command]
async fn pick_markdown_files(app: AppHandle) -> Result<Vec<ImportedMarkdownFile>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("选择要反向同步的 Markdown 文件")
        .add_filter("Markdown", &["md", "markdown"])
        .pick_files(move |files| {
            let paths: Vec<PathBuf> = files
                .unwrap_or_default()
                .into_iter()
                .filter_map(|f| f.into_path().ok())
                .collect();
            let _ = tx.send(paths);
        });

    let paths = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().unwrap_or_default())
        .await
        .map_err(|e| format!("打开文件选择器失败: {e}"))?;

    let mut result = Vec::with_capacity(paths.len());
    for path in paths {
        let file_name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("import.md")
            .to_string();
        let content =
            fs::read_to_string(&path).map_err(|e| format!("读取 {file_name} 失败: {e}"))?;
        result.push(ImportedMarkdownFile { file_name, content });
    }
    Ok(result)
}

#[tauri::command]
fn load_custom_templates(app: AppHandle) -> String {
    let Ok(path) = config_file_path(&app, CUSTOM_TEMPLATES_FILE) else {
        return "[]".to_string();
    };
    fs::read_to_string(path).unwrap_or_else(|_| "[]".to_string())
}

#[tauri::command]
fn save_custom_templates(app: AppHandle, json_string: String) -> Result<(), String> {
    let path = config_file_path(&app, CUSTOM_TEMPLATES_FILE)?;
    atomic_write_text(&path, &json_string)
}

#[tauri::command]
fn init_agent_bridge(
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    state_json: String,
    protocol_md: String,
) -> Result<String, String> {
    init_agent_bridge_dir(&auth.ensure(&dir_path)?, &state_json, &protocol_md)
}

#[tauri::command]
fn write_agent_bridge_state(
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    state_json: String,
) -> Result<(), String> {
    write_agent_bridge_state_file(&auth.ensure(&dir_path)?, &state_json)
}

#[tauri::command]
fn poll_agent_bridge_inbox(
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
) -> Result<Vec<AgentBridgeCommand>, String> {
    poll_agent_bridge_inbox_dir(&auth.ensure(&dir_path)?)
}

#[tauri::command]
fn complete_agent_bridge_command(
    auth: State<'_, AuthorizedDirs>,
    dir_path: String,
    file_name: String,
    result_json: String,
) -> Result<(), String> {
    complete_agent_bridge_cmd(&auth.ensure(&dir_path)?, &file_name, &result_json)
}

#[tauri::command]
fn get_close_to_tray(state: State<'_, TrayRuntimeState>) -> bool {
    state.close_to_tray.load(Ordering::Relaxed)
}

#[tauri::command]
fn set_close_to_tray(
    app: AppHandle,
    state: State<'_, TrayRuntimeState>,
    enabled: bool,
) -> Result<bool, String> {
    state.close_to_tray.store(enabled, Ordering::Relaxed);
    save_close_to_tray(&app, enabled)?;
    if let Ok(guard) = state.tray_toggle_item.lock() {
        if let Some(item) = guard.as_ref() {
            let _ = item.set_checked(enabled);
        }
    }
    let _ = app.emit("tray-settings-changed", enabled);
    Ok(enabled)
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let runtime_state = AiRuntimeState::new().expect("failed to initialize HTTP runtime state");
    let tray_state = TrayRuntimeState::new();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .manage(runtime_state)
        .manage(tray_state)
        .manage(AuthorizedDirs::default())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let settings = load_settings(app.handle());
            let auth_state = app.state::<AuthorizedDirs>();
            if let Some(ref last_dir) = settings.last_project_dir {
                let p = PathBuf::from(last_dir);
                if p.is_dir() {
                    auth_state.authorize(&p);
                }
            }
            for item in &settings.recent_projects {
                let p = PathBuf::from(&item.path);
                if p.is_dir() {
                    auth_state.authorize(&p);
                }
            }
            for ef in &settings.authorized_engine_files {
                let p = PathBuf::from(ef);
                if p.is_file() {
                    let _ = auth_state.authorize_engine_file(&p);
                }
            }
            let initial_close_to_tray = settings.close_to_tray;
            let state = app.state::<TrayRuntimeState>();
            state
                .close_to_tray
                .store(initial_close_to_tray, Ordering::Relaxed);

            let show_item = MenuItem::with_id(app, "tray_show", "显示主窗口", true, None::<&str>)?;
            let hide_item = MenuItem::with_id(app, "tray_hide", "隐藏到托盘", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let close_to_tray_item = CheckMenuItem::with_id(
                app,
                "tray_toggle_close_to_tray",
                "关闭窗口时最小化到托盘",
                true,
                initial_close_to_tray,
                None::<&str>,
            )?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "tray_quit", "完全退出", true, None::<&str>)?;

            let tray_menu = Menu::with_items(
                app,
                &[
                    &show_item,
                    &hide_item,
                    &sep1,
                    &close_to_tray_item,
                    &sep2,
                    &quit_item,
                ],
            )?;

            if let Ok(mut guard) = state.tray_toggle_item.lock() {
                *guard = Some(close_to_tray_item);
            }

            let mut tray_builder = TrayIconBuilder::with_id("koka-main-tray")
                .tooltip("节点地图-KOKA（点击打开主窗口）")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    }
                    | TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } => {
                        show_main_window(tray.app_handle());
                    }
                    _ => {}
                })
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "tray_show" => show_main_window(app),
                    "tray_hide" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.hide();
                            let _ = window.emit("window-hidden-to-tray", ());
                        }
                    }
                    "tray_toggle_close_to_tray" => {
                        let tray_state = app.state::<TrayRuntimeState>();
                        let next = !tray_state.close_to_tray.load(Ordering::Relaxed);
                        tray_state.close_to_tray.store(next, Ordering::Relaxed);
                        let _ = save_close_to_tray(app, next);
                        if let Ok(guard) = tray_state.tray_toggle_item.lock() {
                            if let Some(item) = guard.as_ref() {
                                let _ = item.set_checked(next);
                            }
                        }
                        let _ = app.emit("tray-settings-changed", next);
                    }
                    "tray_quit" => {
                        request_graceful_quit(app);
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _tray = tray_builder.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let tray_state = window.state::<TrayRuntimeState>();
                    api.prevent_close();
                    if tray_state.close_to_tray.load(Ordering::Relaxed) {
                        let _ = window.hide();
                        let _ = window.emit("window-hidden-to-tray", ());
                    } else {
                        request_graceful_quit(window.app_handle());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            select_project_directory,
            get_last_project_dir,
            get_recent_projects,
            remove_recent_project,
            open_in_explorer,
            read_project,
            write_project,
            save_asset,
            resolve_asset_path,
            export_files,
            save_snapshot,
            list_snapshots,
            read_snapshot,
            load_ai_settings,
            save_ai_settings,
            ai_list_models,
            ai_chat_completion,
            ai_chat_completion_stream,
            cancel_ai_stream,
            pick_markdown_files,
            pick_engine_table_file,
            read_engine_table_file,
            write_engine_table_file,
            load_custom_templates,
            save_custom_templates,
            init_agent_bridge,
            write_agent_bridge_state,
            poll_agent_bridge_inbox,
            complete_agent_bridge_command,
            get_close_to_tray,
            set_close_to_tray,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running 节点地图-KOKA application");
}
