use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const SETTINGS_FILE: &str = "settings.json";
const AI_SETTINGS_FILE: &str = "ai_settings.json";
const CUSTOM_TEMPLATES_FILE: &str = "custom_templates.json";
const PROJECT_FILE: &str = "project.json";
const ASSETS_DIR: &str = "assets";
const EXPORTS_DIR: &str = "exports";
const SNAPSHOTS_DIR: &str = ".snapshots";

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppSettings {
    last_project_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSettings {
    pub preset_id: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub temperature: f32,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            preset_id: "ollama".to_string(),
            base_url: "http://localhost:11434/v1".to_string(),
            api_key: String::new(),
            model: "qwen2.5:7b".to_string(),
            temperature: 0.4,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "event", content = "data")]
pub enum StreamChunkEvent {
    Delta(String),
    Done,
}

fn parse_sse_delta(line: &str) -> Option<String> {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.starts_with(':') {
        return None;
    }
    let payload = trimmed.strip_prefix("data:")?.trim();
    if payload.is_empty() || payload == "[DONE]" {
        return None;
    }
    let parsed: serde_json::Value = serde_json::from_str(payload).ok()?;
    parsed
        .pointer("/choices/0/delta/content")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedMarkdownFile {
    pub file_name: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAssetResult {
    pub asset_path: String,
    pub full_path: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub export_dir: String,
    pub written: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotEntry {
    pub file_name: String,
    pub label: String,
    pub created_at_ms: u128,
    pub size_bytes: u64,
}

fn unix_ms_now() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn sanitize_filename(name: &str) -> String {
    let raw = Path::new(name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("asset.png");
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        return "asset.png".to_string();
    }
    let stem_upper = Path::new(trimmed)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_uppercase();
    let is_windows_reserved = matches!(
        stem_upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    );
    if is_windows_reserved {
        format!("_{trimmed}")
    } else {
        trimmed.to_string()
    }
}

fn sanitize_label(label: &str) -> String {
    let cleaned: String = label
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' || ('\u{4e00}'..='\u{9fff}').contains(&c)
            {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('_');
    if trimmed.is_empty() {
        "snapshot".to_string()
    } else {
        trimmed.chars().take(48).collect()
    }
}

fn normalize_openai_endpoint(base_url: &str, suffix: &str) -> Result<String, String> {
    let trimmed = base_url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("Base URL 不能为空".to_string());
    }
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("Base URL 必须以 http:// 或 https:// 开头".to_string());
    }
    let clean_suffix = suffix.trim_start_matches('/');
    Ok(format!("{trimmed}/{clean_suffix}"))
}

fn resolve_safe_relative(base_dir: &Path, rel_path: &str) -> Result<PathBuf, String> {
    let candidate = Path::new(rel_path);
    if candidate.is_absolute() {
        return Err(format!("不允许绝对路径: {rel_path}"));
    }
    let mut joined = base_dir.to_path_buf();
    let mut has_normal = false;
    for comp in candidate.components() {
        match comp {
            Component::Normal(part) => {
                joined.push(part);
                has_normal = true;
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(format!("检测到非法路径跳转: {rel_path}"));
            }
        }
    }
    if !has_normal {
        return Err("相对路径不能为空".to_string());
    }
    if base_dir.exists() {
        let canon_base = base_dir
            .canonicalize()
            .map_err(|e| format!("无法规范化基准目录: {e}"))?;
        let mut check = joined.as_path();
        while !check.exists() {
            if let Some(parent) = check.parent() {
                check = parent;
            } else {
                break;
            }
        }
        if check.exists() {
            let canon_existing = check
                .canonicalize()
                .map_err(|e| format!("无法校验目标路径: {e}"))?;
            if !canon_existing.starts_with(&canon_base) {
                return Err(format!("目标路径超出允许目录: {rel_path}"));
            }
        }
    }
    Ok(joined)
}

fn strip_data_url_prefix(input: &str) -> &str {
    if let Some(pos) = input.find(";base64,") {
        &input[pos + ";base64,".len()..]
    } else if let Some(rest) = input.strip_prefix("data:") {
        if let Some(comma) = rest.find(',') {
            &rest[comma + 1..]
        } else {
            input
        }
    } else {
        input
    }
}

fn decode_base64_image(data_url_or_base64: &str) -> Result<Vec<u8>, String> {
    let payload: String = strip_data_url_prefix(data_url_or_base64)
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    BASE64_STANDARD
        .decode(payload.as_bytes())
        .map_err(|e| format!("图片 Base64 解码失败: {e}"))
}

fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| "目标路径缺少父目录".to_string())?;
    fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    let tmp_name = format!(
        ".{}.{}.tmp",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file"),
        unix_ms_now()
    );
    let tmp_path = parent.join(tmp_name);
    fs::write(&tmp_path, bytes).map_err(|e| format!("写入临时文件失败: {e}"))?;
    if let Err(err) = fs::rename(&tmp_path, target) {
        if target.exists() {
            let _ = fs::remove_file(target);
            fs::rename(&tmp_path, target).map_err(|e| {
                let _ = fs::remove_file(&tmp_path);
                format!("替换目标文件失败: {e} ({err})")
            })?;
        } else {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("移动临时文件失败: {err}"));
        }
    }
    Ok(())
}

fn atomic_write_text(target: &Path, content: &str) -> Result<(), String> {
    atomic_write_bytes(target, content.as_bytes())
}

fn config_file_path(app: &AppHandle, file_name: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("获取应用配置目录失败: {e}"))?;
    Ok(dir.join(file_name))
}

fn load_settings(app: &AppHandle) -> AppSettings {
    let Ok(path) = config_file_path(app, SETTINGS_FILE) else {
        return AppSettings::default();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<AppSettings>(&s).ok())
        .unwrap_or_default()
}

fn save_last_dir(app: &AppHandle, dir_path: &str) {
    if let Ok(path) = config_file_path(app, SETTINGS_FILE) {
        let settings = AppSettings {
            last_project_dir: Some(dir_path.to_string()),
        };
        if let Ok(json) = serde_json::to_string_pretty(&settings) {
            let _ = atomic_write_text(&path, &json);
        }
    }
}

fn allow_project_scope(app: &AppHandle, dir_path: &Path) -> Result<(), String> {
    app.asset_protocol_scope()
        .allow_directory(dir_path, true)
        .map_err(|e| format!("注册本地资源访问权限失败: {e}"))
}

fn write_asset_to_dir(
    dir_path: &Path,
    filename: &str,
    base64_data: &str,
) -> Result<(String, PathBuf), String> {
    let assets_dir = dir_path.join(ASSETS_DIR);
    fs::create_dir_all(&assets_dir).map_err(|e| format!("创建 assets 目录失败: {e}"))?;

    let bytes = decode_base64_image(base64_data)?;
    let safe_name = sanitize_filename(filename);
    let mut final_name = safe_name.clone();
    let mut target = assets_dir.join(&final_name);

    if target.exists() {
        let existing = fs::read(&target).ok();
        if existing.as_deref() != Some(bytes.as_slice()) {
            let stem = Path::new(&safe_name)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("asset");
            let ext = Path::new(&safe_name)
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("");
            final_name = if ext.is_empty() {
                format!("{stem}_{}", unix_ms_now())
            } else {
                format!("{stem}_{}.{ext}", unix_ms_now())
            };
            target = assets_dir.join(&final_name);
        }
    }

    if !target.exists() {
        atomic_write_bytes(&target, &bytes)?;
    }
    Ok((format!("{ASSETS_DIR}/{final_name}"), target))
}

fn write_exports_to_dir(
    dir_path: &Path,
    files_map: &HashMap<String, String>,
) -> Result<ExportResult, String> {
    let export_dir = dir_path.join(EXPORTS_DIR);
    fs::create_dir_all(&export_dir).map_err(|e| format!("创建 exports 目录失败: {e}"))?;
    let mut written = Vec::with_capacity(files_map.len());
    for (rel_name, content) in files_map {
        let target = resolve_safe_relative(&export_dir, rel_name)?;
        atomic_write_text(&target, content)?;
        written.push(target.to_string_lossy().to_string());
    }
    written.sort();
    Ok(ExportResult {
        export_dir: export_dir.to_string_lossy().to_string(),
        written,
    })
}

fn write_snapshot_to_dir(
    dir_path: &Path,
    label: &str,
    json_string: &str,
) -> Result<SnapshotEntry, String> {
    let snap_dir = dir_path.join(SNAPSHOTS_DIR);
    fs::create_dir_all(&snap_dir).map_err(|e| format!("创建快照目录失败: {e}"))?;
    let ts = unix_ms_now();
    let safe_label = sanitize_label(label);
    let file_name = format!("{ts}__{safe_label}.json");
    let target = snap_dir.join(&file_name);
    atomic_write_text(&target, json_string)?;
    Ok(SnapshotEntry {
        file_name,
        label: safe_label,
        created_at_ms: ts,
        size_bytes: json_string.len() as u64,
    })
}

fn list_snapshots_in_dir(dir_path: &Path) -> Result<Vec<SnapshotEntry>, String> {
    let snap_dir = dir_path.join(SNAPSHOTS_DIR);
    if !snap_dir.exists() {
        return Ok(Vec::new());
    }
    let mut entries = Vec::new();
    for item in fs::read_dir(&snap_dir).map_err(|e| format!("读取快照目录失败: {e}"))? {
        let item = item.map_err(|e| format!("读取快照项失败: {e}"))?;
        let path = item.path();
        if path.extension().and_then(|s| s.to_str()) != Some("json") {
            continue;
        }
        let file_name = item.file_name().to_string_lossy().to_string();
        let meta = item.metadata().ok();
        let size_bytes = meta.map(|m| m.len()).unwrap_or(0);
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(&file_name);
        let (created_at_ms, label) = if let Some((ts_str, lbl)) = stem.split_once("__") {
            (ts_str.parse::<u128>().unwrap_or(0), lbl.to_string())
        } else {
            (0, stem.to_string())
        };
        entries.push(SnapshotEntry {
            file_name,
            label,
            created_at_ms,
            size_bytes,
        });
    }
    entries.sort_by(|a, b| b.created_at_ms.cmp(&a.created_at_ms));
    Ok(entries)
}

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
async fn ai_list_models(base_url: String, api_key: String) -> Result<Vec<String>, String> {
    let url = normalize_openai_endpoint(&base_url, "models")?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败: {e}"))?;

    let mut req = client.get(&url);
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("连接模型服务失败 ({url}): {e}"))?;
    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("读取模型列表响应失败: {e}"))?;

    if !status.is_success() {
        return Err(format!("模型服务返回错误 {status}: {body}"));
    }

    let parsed: serde_json::Value =
        serde_json::from_str(&body).map_err(|e| format!("解析模型列表 JSON 失败: {e}"))?;
    let mut models = Vec::new();
    if let Some(arr) = parsed.get("data").and_then(|v| v.as_array()) {
        for item in arr {
            if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                models.push(id.to_string());
            }
        }
    }
    models.sort();
    Ok(models)
}

#[tauri::command]
async fn ai_chat_completion(
    base_url: String,
    api_key: String,
    model: String,
    messages: Vec<ChatMessage>,
    temperature: f32,
) -> Result<String, String> {
    if model.trim().is_empty() {
        return Err("请先配置模型名称".to_string());
    }
    let url = normalize_openai_endpoint(&base_url, "chat/completions")?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败: {e}"))?;

    let payload = serde_json::json!({
        "model": model.trim(),
        "messages": messages,
        "temperature": temperature.clamp(0.0, 2.0)
    });

    let mut req = client.post(&url).json(&payload);
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("请求模型接口失败 ({url}): {e}"))?;
    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("读取模型响应失败: {e}"))?;

    if !status.is_success() {
        let preview: String = body.chars().take(400).collect();
        return Err(format!("模型接口返回错误 {status}: {preview}"));
    }

    let parsed: serde_json::Value =
        serde_json::from_str(&body).map_err(|e| format!("解析模型响应 JSON 失败: {e}"))?;
    let content = parsed
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "响应缺少 choices[0].message.content 字段".to_string())?;
    Ok(content.to_string())
}

#[tauri::command]
async fn ai_chat_completion_stream(
    base_url: String,
    api_key: String,
    model: String,
    messages: Vec<ChatMessage>,
    temperature: f32,
    on_event: Channel<StreamChunkEvent>,
) -> Result<String, String> {
    if model.trim().is_empty() {
        return Err("请先配置模型名称".to_string());
    }
    let url = normalize_openai_endpoint(&base_url, "chat/completions")?;
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败: {e}"))?;

    let payload = serde_json::json!({
        "model": model.trim(),
        "messages": messages,
        "temperature": temperature.clamp(0.0, 2.0),
        "stream": true
    });

    let mut req = client.post(&url).json(&payload);
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("请求模型接口失败 ({url}): {e}"))?;
    let status = resp.status();
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    if !status.is_success() {
        let body = resp.text().await.unwrap_or_default();
        let preview: String = body.chars().take(400).collect();
        return Err(format!("模型接口返回错误 {status}: {preview}"));
    }

    if content_type.contains("application/json") {
        let body = resp
            .text()
            .await
            .map_err(|e| format!("读取模型响应失败: {e}"))?;
        let parsed: serde_json::Value =
            serde_json::from_str(&body).map_err(|e| format!("解析模型响应 JSON 失败: {e}"))?;
        let content = parsed
            .pointer("/choices/0/message/content")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "响应缺少 choices[0].message.content 字段".to_string())?
            .to_string();
        let _ = on_event.send(StreamChunkEvent::Delta(content.clone()));
        let _ = on_event.send(StreamChunkEvent::Done);
        return Ok(content);
    }

    let mut stream = resp.bytes_stream();
    let mut line_buf: Vec<u8> = Vec::new();
    let mut accumulated = String::new();
    let mut saw_sse = false;
    let mut raw_fallback: Vec<u8> = Vec::new();

    while let Some(item) = stream.next().await {
        let chunk = item.map_err(|e| format!("读取流式响应中断: {e}"))?;
        if !saw_sse && raw_fallback.len() < 128 * 1024 {
            raw_fallback.extend_from_slice(&chunk);
        }
        line_buf.extend_from_slice(&chunk);
        while let Some(pos) = line_buf.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = line_buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line_bytes);
            if line.trim_start().starts_with("data:") {
                saw_sse = true;
            }
            if let Some(delta) = parse_sse_delta(&line) {
                accumulated.push_str(&delta);
                let _ = on_event.send(StreamChunkEvent::Delta(delta));
            }
        }
    }

    if !line_buf.is_empty() {
        let line = String::from_utf8_lossy(&line_buf);
        if line.trim_start().starts_with("data:") {
            saw_sse = true;
        }
        if let Some(delta) = parse_sse_delta(&line) {
            accumulated.push_str(&delta);
            let _ = on_event.send(StreamChunkEvent::Delta(delta));
        }
    }

    if !saw_sse && accumulated.is_empty() && !raw_fallback.is_empty() {
        let raw_text = String::from_utf8_lossy(&raw_fallback);
        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&raw_text) {
            if let Some(content) = parsed
                .pointer("/choices/0/message/content")
                .and_then(|v| v.as_str())
            {
                accumulated = content.to_string();
                let _ = on_event.send(StreamChunkEvent::Delta(accumulated.clone()));
            }
        }
    }

    let _ = on_event.send(StreamChunkEvent::Done);
    Ok(accumulated)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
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
            pick_markdown_files,
            load_custom_templates,
            save_custom_templates
        ])
        .run(tauri::generate_context!())
        .expect("error while running 节点地图-KOKA application");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_test_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("koka_nodemap_test_{tag}_{}", unix_ms_now()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn sanitize_filename_blocks_traversal_and_invalid_chars() {
        assert_eq!(sanitize_filename("../evil:a*b?.png"), "evil_a_b_.png");
        assert_eq!(sanitize_filename(".."), "asset.png");
        assert_eq!(sanitize_filename("   "), "asset.png");
        assert_eq!(sanitize_filename("CON.png"), "_CON.png");
        assert_eq!(sanitize_filename("hero_ref.webp"), "hero_ref.webp");
    }

    #[test]
    fn resolve_safe_relative_rejects_escape() {
        let base = temp_test_dir("safe");
        assert!(resolve_safe_relative(&base, "../secret.md").is_err());
        assert!(resolve_safe_relative(&base, "sub/../../secret.md").is_err());
        assert!(resolve_safe_relative(&base, "INDEX.md").is_ok());
        assert!(resolve_safe_relative(&base, "nested/doc.md").is_ok());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn normalize_openai_endpoint_handles_slashes_and_rejects_invalid() {
        assert_eq!(
            normalize_openai_endpoint("http://localhost:11434/v1/", "chat/completions").unwrap(),
            "http://localhost:11434/v1/chat/completions"
        );
        assert_eq!(
            normalize_openai_endpoint("https://api.openai.com/v1", "/models").unwrap(),
            "https://api.openai.com/v1/models"
        );
        assert!(normalize_openai_endpoint("ftp://bad.host/v1", "models").is_err());
        assert!(normalize_openai_endpoint("   ", "models").is_err());
    }

    #[test]
    fn decode_svg_and_png_data_urls() {
        let svg_raw = "<svg></svg>";
        let svg_b64 = BASE64_STANDARD.encode(svg_raw.as_bytes());
        let url = format!("data:image/svg+xml;base64,{svg_b64}");
        assert_eq!(decode_base64_image(&url).unwrap(), svg_raw.as_bytes());

        let png_b64 = BASE64_STANDARD.encode(b"fake-png");
        let url2 = format!("data:image/png;base64,{png_b64}");
        assert_eq!(decode_base64_image(&url2).unwrap(), b"fake-png");
    }

    #[test]
    fn asset_write_dedup_and_rename_on_collision() {
        let base = temp_test_dir("asset");
        let b1 = format!("data:image/png;base64,{}", BASE64_STANDARD.encode(b"same"));
        let b2 = format!("data:image/png;base64,{}", BASE64_STANDARD.encode(b"diff"));
        let (rel1, _) = write_asset_to_dir(&base, "shot.png", &b1).unwrap();
        let (rel_same, _) = write_asset_to_dir(&base, "shot.png", &b1).unwrap();
        let (rel_diff, _) = write_asset_to_dir(&base, "shot.png", &b2).unwrap();
        assert_eq!(rel1, "assets/shot.png");
        assert_eq!(rel_same, "assets/shot.png");
        assert_ne!(rel_diff, "assets/shot.png");
        assert!(base.join(&rel_diff).exists());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn exports_and_snapshots_roundtrip() {
        let base = temp_test_dir("io");
        let mut files = HashMap::new();
        files.insert("INDEX.md".to_string(), "# Index".to_string());
        let res = write_exports_to_dir(&base, &files).unwrap();
        assert_eq!(res.written.len(), 1);
        assert_eq!(
            fs::read_to_string(base.join("exports").join("INDEX.md")).unwrap(),
            "# Index"
        );

        let mut bad = HashMap::new();
        bad.insert("../escape.md".to_string(), "nope".to_string());
        assert!(write_exports_to_dir(&base, &bad).is_err());

        let snap = write_snapshot_to_dir(&base, "v1.1_里程碑", "{\"ok\":true}").unwrap();
        let list = list_snapshots_in_dir(&base).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].file_name, snap.file_name);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn parse_sse_delta_handles_data_done_and_comments() {
        assert_eq!(parse_sse_delta(": keep-alive"), None);
        assert_eq!(parse_sse_delta(""), None);
        assert_eq!(parse_sse_delta("data: [DONE]"), None);
        assert_eq!(
            parse_sse_delta(r#"data: {"choices":[{"delta":{"content":"你好"}}]}"#),
            Some("你好".to_string())
        );
        assert_eq!(
            parse_sse_delta(r#"data: {"choices":[{"delta":{}}]}"#),
            None
        );
        assert_eq!(
            parse_sse_delta(r#"data:{"choices":[{"delta":{"content":"世界"}}]}"#),
            Some("世界".to_string())
        );
    }
}
