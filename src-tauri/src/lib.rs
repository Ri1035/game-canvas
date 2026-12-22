mod ai_proxy;
mod fs_ops;

use ai_proxy::{
    ai_chat_completion, ai_chat_completion_stream, ai_list_models, cancel_ai_stream,
    AiRuntimeState, AiSettings,
};
use fs_ops::{
    allow_project_scope, atomic_write_text, complete_agent_bridge_cmd, config_file_path,
    init_agent_bridge_dir, list_snapshots_in_dir, load_settings, poll_agent_bridge_inbox_dir,
    resolve_safe_relative, save_last_dir, write_agent_bridge_state_file, write_asset_to_dir,
    write_exports_to_dir, write_snapshot_to_dir, AgentBridgeCommand, ExportResult,
    ImportedMarkdownFile, SaveAssetResult, SnapshotEntry, AI_SETTINGS_FILE, CUSTOM_TEMPLATES_FILE,
    PROJECT_FILE, SNAPSHOTS_DIR,
};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
async fn select_project_directory(app: AppHandle) -> Result<Option<String>, String> {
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
            allow_project_scope(&app, &path)?;
            save_last_dir(&app, dir);
        }
    }
    Ok(picked)
}

#[tauri::command]
fn get_last_project_dir(app: AppHandle) -> Option<String> {
    let dir = load_settings(&app).last_project_dir?;
    let path = PathBuf::from(&dir);
    if path.is_dir() {
        let _ = allow_project_scope(&app, &path);
        Some(dir)
    } else {
        None
    }
}

#[tauri::command]
fn read_project(app: AppHandle, dir_path: String) -> Result<Option<String>, String> {
    let dir = PathBuf::from(&dir_path);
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
fn write_project(app: AppHandle, dir_path: String, json_string: String) -> Result<String, String> {
    let dir = PathBuf::from(&dir_path);
    fs::create_dir_all(&dir).map_err(|e| format!("创建项目目录失败: {e}"))?;
    let file = dir.join(PROJECT_FILE);
    atomic_write_text(&file, &json_string)?;
    allow_project_scope(&app, &dir)?;
    save_last_dir(&app, &dir_path);
    Ok(file.to_string_lossy().to_string())
}

#[tauri::command]
fn save_asset(
    app: AppHandle,
    dir_path: String,
    filename: String,
    base64_data: String,
) -> Result<SaveAssetResult, String> {
    let dir = PathBuf::from(&dir_path);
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
    dir_path: String,
    asset_path: String,
) -> Result<Option<String>, String> {
    let dir = PathBuf::from(&dir_path);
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
    dir_path: String,
    files_map: HashMap<String, String>,
) -> Result<ExportResult, String> {
    let dir = PathBuf::from(&dir_path);
    write_exports_to_dir(&dir, &files_map)
}

#[tauri::command]
fn save_snapshot(
    dir_path: String,
    label: String,
    json_string: String,
) -> Result<SnapshotEntry, String> {
    let dir = PathBuf::from(&dir_path);
    write_snapshot_to_dir(&dir, &label, &json_string)
}

#[tauri::command]
fn list_snapshots(dir_path: String) -> Result<Vec<SnapshotEntry>, String> {
    let dir = PathBuf::from(&dir_path);
    list_snapshots_in_dir(&dir)
}

#[tauri::command]
fn read_snapshot(dir_path: String, file_name: String) -> Result<String, String> {
    let snap_dir = PathBuf::from(&dir_path).join(SNAPSHOTS_DIR);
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
fn init_agent_bridge(dir_path: String, state_json: String, protocol_md: String) -> Result<String, String> {
    init_agent_bridge_dir(&PathBuf::from(dir_path), &state_json, &protocol_md)
}

#[tauri::command]
fn write_agent_bridge_state(dir_path: String, state_json: String) -> Result<(), String> {
    write_agent_bridge_state_file(&PathBuf::from(dir_path), &state_json)
}

#[tauri::command]
fn poll_agent_bridge_inbox(dir_path: String) -> Result<Vec<AgentBridgeCommand>, String> {
    poll_agent_bridge_inbox_dir(&PathBuf::from(dir_path))
}

#[tauri::command]
fn complete_agent_bridge_command(
    dir_path: String,
    file_name: String,
    result_json: String,
) -> Result<(), String> {
    complete_agent_bridge_cmd(&PathBuf::from(dir_path), &file_name, &result_json)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let runtime_state = AiRuntimeState::new().expect("failed to initialize HTTP runtime state");
    tauri::Builder::default()
        .manage(runtime_state)
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            select_project_directory,
            get_last_project_dir,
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
            load_custom_templates,
            save_custom_templates,
            init_agent_bridge,
            write_agent_bridge_state,
            poll_agent_bridge_inbox,
            complete_agent_bridge_command
        ])
        .run(tauri::generate_context!())
        .expect("error while running 节点地图-KOKA application");
}
