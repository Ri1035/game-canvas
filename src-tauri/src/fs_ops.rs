use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

pub const SETTINGS_FILE: &str = "settings.json";
pub const AI_SETTINGS_FILE: &str = "ai_settings.json";
pub const CUSTOM_TEMPLATES_FILE: &str = "custom_templates.json";
pub const PROJECT_FILE: &str = "project.json";
pub const ASSETS_DIR: &str = "assets";
pub const EXPORTS_DIR: &str = "exports";
pub const SNAPSHOTS_DIR: &str = ".snapshots";
pub const AGENT_BRIDGE_DIR: &str = ".agent_bridge";
pub const AGENT_BRIDGE_INBOX: &str = "inbox";
pub const AGENT_BRIDGE_PROCESSED: &str = "processed";
pub const PROJECT_BACKUP_FILE: &str = "project.json.bak";
pub const AGENT_BRIDGE_MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
pub const AGENT_BRIDGE_SETTLE_MS: u128 = 800;
pub const MAX_RECENT_PROJECTS: usize = 10;
pub const MAX_AUTHORIZED_ENGINE_FILES: usize = 64;

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

pub fn is_allowed_engine_table_ext(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .as_deref(),
        Some("json" | "csv")
    )
}

/// 已授权的项目目录与外部引擎数据表白名单：
/// - 目录仅允许经目录选择框选中或 settings.json 记忆的历史项目目录；
/// - 外部引擎数据表仅允许经文件对话框选中的 .json / .csv 文件。
#[derive(Default)]
pub struct AuthorizedDirs {
    dirs: Mutex<HashSet<PathBuf>>,
    engine_files: Mutex<HashSet<PathBuf>>,
}

impl AuthorizedDirs {
    fn canonical_key(path: &Path) -> Option<PathBuf> {
        path.canonicalize().ok()
    }

    pub fn authorize(&self, path: &Path) {
        if let Some(key) = Self::canonical_key(path) {
            if let Ok(mut guard) = self.dirs.lock() {
                guard.insert(key);
            }
        }
    }

    pub fn authorize_engine_file(&self, file_path: &Path) -> Result<(), String> {
        if !is_allowed_engine_table_ext(file_path) {
            return Err("仅支持绑定 .json 或 .csv 数据表文件".to_string());
        }
        if let Some(key) = Self::canonical_key(file_path) {
            if let Ok(mut guard) = self.engine_files.lock() {
                guard.insert(key);
            }
            return Ok(());
        }
        Err(format!("数据表文件不存在或无法访问: {}", file_path.display()))
    }

    pub fn ensure(&self, dir_path: &str) -> Result<PathBuf, String> {
        let path = PathBuf::from(dir_path);
        let key = Self::canonical_key(&path)
            .ok_or_else(|| format!("项目目录不存在或无法访问: {dir_path}"))?;
        let allowed = self
            .dirs
            .lock()
            .map(|guard| guard.contains(&key))
            .unwrap_or(false);
        if allowed {
            Ok(path)
        } else {
            Err(format!("未授权的项目目录，请通过「打开/切换目录」重新选择: {dir_path}"))
        }
    }

    /// 解析并校验游戏引擎数据表路径：
    /// 1. 项目目录内的安全相对路径（如 `data/skills.json`）只要项目目录已授权即可读写（支持新建）；
    /// 2. 跨目录或绝对路径必须位于经文件对话框授权过的 `engine_files` 白名单中，且仅限 `.json` / `.csv`。
    pub fn resolve_engine_table_path(
        &self,
        project_dir: Option<&str>,
        binding_path: &str,
    ) -> Result<PathBuf, String> {
        let trimmed = binding_path.trim();
        if trimmed.is_empty() {
            return Err("数据表路径不能为空".to_string());
        }
        let raw_path = Path::new(trimmed);
        if !is_allowed_engine_table_ext(raw_path) {
            return Err("仅允许读写 .json 或 .csv 格式的数据表文件".to_string());
        }

        if let Some(proj_str) = project_dir.filter(|s| !s.trim().is_empty()) {
            let proj_base = self.ensure(proj_str)?;
            if !raw_path.is_absolute() {
                if let Ok(rel_target) = resolve_safe_relative(&proj_base, trimmed) {
                    return Ok(rel_target);
                }
            }
            let candidate = if raw_path.is_absolute() {
                raw_path.to_path_buf()
            } else {
                proj_base.join(raw_path)
            };
            if let Some(canon) = Self::canonical_key(&candidate) {
                if let Some(canon_proj) = Self::canonical_key(&proj_base) {
                    if canon.starts_with(&canon_proj) {
                        return Ok(candidate);
                    }
                }
                let allowed = self
                    .engine_files
                    .lock()
                    .map(|g| g.contains(&canon))
                    .unwrap_or(false);
                if allowed {
                    return Ok(candidate);
                }
            }
            return Err(format!(
                "外部引擎数据表未授权或不存在，请重新点击「绑定引擎表」选择文件: {trimmed}"
            ));
        }

        if raw_path.is_absolute() {
            if let Some(canon) = Self::canonical_key(raw_path) {
                let allowed = self
                    .engine_files
                    .lock()
                    .map(|g| g.contains(&canon))
                    .unwrap_or(false);
                if allowed {
                    return Ok(raw_path.to_path_buf());
                }
            }
        }
        Err("请先绑定项目目录或通过文件选择器授权该数据表文件".to_string())
    }
}

fn default_close_to_tray() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecentProjectEntry {
    pub path: String,
    pub name: String,
    pub opened_at_ms: u128,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub last_project_dir: Option<String>,
    #[serde(default = "default_close_to_tray")]
    pub close_to_tray: bool,
    #[serde(default)]
    pub recent_projects: Vec<RecentProjectEntry>,
    #[serde(default)]
    pub authorized_engine_files: Vec<String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            last_project_dir: None,
            close_to_tray: true,
            recent_projects: Vec::new(),
            authorized_engine_files: Vec::new(),
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedEngineTableFile {
    pub binding_path: String,
    pub display_path: String,
    pub format: String,
    pub content: String,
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

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentBridgeCommand {
    pub file_name: String,
    pub content: String,
}

pub fn unix_ms_now() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

pub fn sanitize_filename(name: &str) -> String {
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

pub fn sanitize_label(label: &str) -> String {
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

pub fn resolve_safe_relative(base_dir: &Path, rel_path: &str) -> Result<PathBuf, String> {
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

pub fn decode_base64_image(data_url_or_base64: &str) -> Result<Vec<u8>, String> {
    let payload: String = strip_data_url_prefix(data_url_or_base64)
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    BASE64_STANDARD
        .decode(payload.as_bytes())
        .map_err(|e| format!("图片 Base64 解码失败: {e}"))
}

pub fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| "目标路径缺少父目录".to_string())?;
    fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    let tmp_name = format!(
        ".{}.{}.{}.tmp",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file"),
        unix_ms_now(),
        TMP_COUNTER.fetch_add(1, Ordering::Relaxed)
    );
    let tmp_path = parent.join(tmp_name);
    fs::write(&tmp_path, bytes).map_err(|e| format!("写入临时文件失败: {e}"))?;
    // std::fs::rename 在 Windows 上会替换已存在的目标文件；失败时保留原文件与临时文件，绝不先删目标
    if let Err(first_err) = fs::rename(&tmp_path, target) {
        std::thread::sleep(std::time::Duration::from_millis(60));
        if let Err(second_err) = fs::rename(&tmp_path, target) {
            if !target.exists() {
                let _ = fs::remove_file(&tmp_path);
            }
            return Err(format!(
                "替换目标文件失败（原文件未改动）: {second_err} ({first_err})"
            ));
        }
    }
    Ok(())
}

pub fn atomic_write_text(target: &Path, content: &str) -> Result<(), String> {
    atomic_write_bytes(target, content.as_bytes())
}

/// 写入 project.json 前把上一版内容备份为 project.json.bak（内容相同则跳过）。
pub fn write_project_with_backup(dir: &Path, json_string: &str) -> Result<PathBuf, String> {
    let file = dir.join(PROJECT_FILE);
    if let Ok(previous) = fs::read(&file) {
        if !previous.is_empty() && previous != json_string.as_bytes() {
            let _ = atomic_write_bytes(&dir.join(PROJECT_BACKUP_FILE), &previous);
        }
    }
    atomic_write_text(&file, json_string)?;
    Ok(file)
}

pub fn config_file_path(app: &AppHandle, file_name: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("获取应用配置目录失败: {e}"))?;
    Ok(dir.join(file_name))
}

pub fn load_settings(app: &AppHandle) -> AppSettings {
    let Ok(path) = config_file_path(app, SETTINGS_FILE) else {
        return AppSettings::default();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<AppSettings>(&s).ok())
        .unwrap_or_default()
}

pub fn save_settings(app: &AppHandle, settings: &AppSettings) -> Result<(), String> {
    let path = config_file_path(app, SETTINGS_FILE)?;
    let json =
        serde_json::to_string_pretty(settings).map_err(|e| format!("序列化应用配置失败: {e}"))?;
    atomic_write_text(&path, &json)
}

pub fn save_last_dir(app: &AppHandle, dir_path: &str) {
    record_recent_project_with_name(app, dir_path, None);
}

fn normalize_dir_compare_key(p: &str) -> String {
    p.trim()
        .trim_end_matches(['/', '\\'])
        .replace('\\', "/")
        .to_ascii_lowercase()
}

pub fn infer_project_name_from_dir(dir: &Path) -> String {
    let proj_file = dir.join(PROJECT_FILE);
    if let Ok(raw) = fs::read_to_string(&proj_file) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(name) = val.get("name").and_then(|v| v.as_str()) {
                let trimmed = name.trim();
                if !trimmed.is_empty() {
                    return trimmed.to_string();
                }
            }
        }
    }
    dir.file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("未命名项目")
        .to_string()
}

pub fn upsert_recent_project_list(
    list: &mut Vec<RecentProjectEntry>,
    dir_path: &str,
    project_name: &str,
    opened_at_ms: u128,
    max_items: usize,
) {
    let clean_dir = dir_path.trim().trim_end_matches(['/', '\\']).to_string();
    if clean_dir.is_empty() {
        return;
    }
    let key = normalize_dir_compare_key(&clean_dir);
    list.retain(|item| normalize_dir_compare_key(&item.path) != key);
    list.insert(
        0,
        RecentProjectEntry {
            path: clean_dir,
            name: if project_name.trim().is_empty() {
                "未命名项目".to_string()
            } else {
                project_name.trim().to_string()
            },
            opened_at_ms,
        },
    );
    if list.len() > max_items {
        list.truncate(max_items);
    }
}

pub fn remove_recent_project_from_list(list: &mut Vec<RecentProjectEntry>, dir_path: &str) {
    let key = normalize_dir_compare_key(dir_path);
    list.retain(|item| normalize_dir_compare_key(&item.path) != key);
}

pub fn record_recent_project_with_name(
    app: &AppHandle,
    dir_path: &str,
    explicit_name: Option<&str>,
) {
    let mut settings = load_settings(app);
    settings.last_project_dir = Some(dir_path.to_string());
    let resolved_name = explicit_name
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| infer_project_name_from_dir(Path::new(dir_path)));
    upsert_recent_project_list(
        &mut settings.recent_projects,
        dir_path,
        &resolved_name,
        unix_ms_now(),
        MAX_RECENT_PROJECTS,
    );
    let _ = save_settings(app, &settings);
}

pub fn record_authorized_engine_file(app: &AppHandle, file_path: &Path) {
    let full = file_path.to_string_lossy().to_string();
    let key = normalize_dir_compare_key(&full);
    let mut settings = load_settings(app);
    settings
        .authorized_engine_files
        .retain(|item| normalize_dir_compare_key(item) != key);
    settings.authorized_engine_files.insert(0, full);
    if settings.authorized_engine_files.len() > MAX_AUTHORIZED_ENGINE_FILES {
        settings
            .authorized_engine_files
            .truncate(MAX_AUTHORIZED_ENGINE_FILES);
    }
    let _ = save_settings(app, &settings);
}

pub fn format_engine_binding_path(project_dir: Option<&str>, picked_file: &Path) -> String {
    if let Some(proj_str) = project_dir.filter(|s| !s.trim().is_empty()) {
        if let (Ok(canon_proj), Ok(canon_file)) = (Path::new(proj_str).canonicalize(), picked_file.canonicalize()) {
            if let Ok(rel) = canon_file.strip_prefix(&canon_proj) {
                let slash = rel
                    .components()
                    .filter_map(|c| c.as_os_str().to_str())
                    .collect::<Vec<_>>()
                    .join("/");
                if !slash.is_empty() {
                    return slash;
                }
            }
        }
    }
    picked_file.to_string_lossy().to_string()
}

pub fn write_engine_table_with_backup(target: &Path, content: &str) -> Result<PathBuf, String> {
    if !is_allowed_engine_table_ext(target) {
        return Err("仅允许写入 .json 或 .csv 数据表文件".to_string());
    }
    if let Ok(previous) = fs::read(target) {
        if !previous.is_empty() && previous != content.as_bytes() {
            let bak_name = format!(
                "{}.bak",
                target
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("table.json")
            );
            if let Some(parent) = target.parent() {
                let _ = atomic_write_bytes(&parent.join(bak_name), &previous);
            }
        }
    }
    atomic_write_text(target, content)?;
    Ok(target.to_path_buf())
}

pub fn open_directory_in_explorer(base_dir: &Path, sub_dir: Option<&str>) -> Result<String, String> {
    let target = if let Some(sub) = sub_dir.map(str::trim).filter(|s| !s.is_empty()) {
        let joined = resolve_safe_relative(base_dir, sub)?;
        if matches!(
            sub,
            EXPORTS_DIR | ASSETS_DIR | SNAPSHOTS_DIR | AGENT_BRIDGE_DIR
        ) && !joined.exists()
        {
            fs::create_dir_all(&joined).map_err(|e| format!("创建目录 {sub} 失败: {e}"))?;
        }
        if joined.exists() {
            joined
        } else {
            base_dir.to_path_buf()
        }
    } else {
        base_dir.to_path_buf()
    };

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("启动资源管理器失败: {e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("打开访达失败: {e}"))?;
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("打开文件管理器失败: {e}"))?;
    }

    Ok(target.to_string_lossy().to_string())
}

pub fn save_close_to_tray(app: &AppHandle, enabled: bool) -> Result<(), String> {
    let mut settings = load_settings(app);
    settings.close_to_tray = enabled;
    save_settings(app, &settings)
}

pub fn allow_project_scope(app: &AppHandle, dir_path: &Path) -> Result<(), String> {
    app.asset_protocol_scope()
        .allow_directory(dir_path, true)
        .map_err(|e| format!("注册本地资源访问权限失败: {e}"))
}

pub fn write_asset_to_dir(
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

pub fn write_exports_to_dir(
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

pub fn write_snapshot_to_dir(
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

pub fn list_snapshots_in_dir(dir_path: &Path) -> Result<Vec<SnapshotEntry>, String> {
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
    entries.sort_by_key(|a| std::cmp::Reverse(a.created_at_ms));
    Ok(entries)
}

pub fn init_agent_bridge_dir(
    dir_path: &Path,
    state_json: &str,
    protocol_md: &str,
) -> Result<String, String> {
    let bridge = dir_path.join(AGENT_BRIDGE_DIR);
    let inbox = bridge.join(AGENT_BRIDGE_INBOX);
    let processed = bridge.join(AGENT_BRIDGE_PROCESSED);
    fs::create_dir_all(&inbox).map_err(|e| format!("创建 Agent 信箱目录失败: {e}"))?;
    fs::create_dir_all(&processed).map_err(|e| format!("创建 Agent 已处理目录失败: {e}"))?;
    atomic_write_text(&bridge.join("state.json"), state_json)?;
    atomic_write_text(&bridge.join("PROTOCOL.md"), protocol_md)?;
    Ok(bridge.to_string_lossy().to_string())
}

pub fn write_agent_bridge_state_file(dir_path: &Path, state_json: &str) -> Result<(), String> {
    let bridge = dir_path.join(AGENT_BRIDGE_DIR);
    fs::create_dir_all(&bridge).map_err(|e| format!("创建 Agent 桥接目录失败: {e}"))?;
    atomic_write_text(&bridge.join("state.json"), state_json)
}

pub fn poll_agent_bridge_inbox_dir(dir_path: &Path) -> Result<Vec<AgentBridgeCommand>, String> {
    poll_agent_bridge_inbox_dir_with_settle(dir_path, AGENT_BRIDGE_SETTLE_MS)
}

pub fn poll_agent_bridge_inbox_dir_with_settle(
    dir_path: &Path,
    settle_ms: u128,
) -> Result<Vec<AgentBridgeCommand>, String> {
    let inbox = dir_path.join(AGENT_BRIDGE_DIR).join(AGENT_BRIDGE_INBOX);
    if !inbox.exists() {
        return Ok(Vec::new());
    }
    let mut file_names: Vec<String> = Vec::new();
    for item in fs::read_dir(&inbox).map_err(|e| format!("读取 Agent 信箱失败: {e}"))? {
        let item = item.map_err(|e| format!("读取信箱项失败: {e}"))?;
        let path = item.path();
        if !path.is_file() {
            continue;
        }
        if path.extension().and_then(|s| s.to_str()).map(|s| s.eq_ignore_ascii_case("json")) != Some(true) {
            continue;
        }
        let name = item.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let meta = match item.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.len() > AGENT_BRIDGE_MAX_FILE_BYTES {
            continue;
        }
        // 最近 settle_ms 内仍在写入的文件先跳过，避免读到半个 JSON 被当作失败归档
        if settle_ms > 0 {
            let still_writing = meta
                .modified()
                .ok()
                .and_then(|t| SystemTime::now().duration_since(t).ok())
                .map(|age| age.as_millis() < settle_ms)
                .unwrap_or(false);
            if still_writing {
                continue;
            }
        }
        file_names.push(name);
    }
    file_names.sort();
    file_names.truncate(10);

    let mut commands = Vec::with_capacity(file_names.len());
    for file_name in file_names {
        let target = resolve_safe_relative(&inbox, &file_name)?;
        if let Ok(content) = fs::read_to_string(&target) {
            commands.push(AgentBridgeCommand { file_name, content });
        }
    }
    Ok(commands)
}

pub fn complete_agent_bridge_cmd(
    dir_path: &Path,
    file_name: &str,
    result_json: &str,
) -> Result<(), String> {
    let bridge = dir_path.join(AGENT_BRIDGE_DIR);
    let inbox = bridge.join(AGENT_BRIDGE_INBOX);
    let processed = bridge.join(AGENT_BRIDGE_PROCESSED);
    fs::create_dir_all(&processed).map_err(|e| format!("创建 Agent 已处理目录失败: {e}"))?;

    let src = resolve_safe_relative(&inbox, file_name)?;
    let safe_name = sanitize_filename(file_name);
    let archived_name = format!("{}__{}", unix_ms_now(), safe_name);
    let dst = processed.join(&archived_name);
    if src.exists() {
        fs::rename(&src, &dst)
            .or_else(|_| {
                fs::copy(&src, &dst)?;
                fs::remove_file(&src)
            })
            .map_err(|e| format!("归档 Agent 指令失败: {e}"))?;
    }
    let result_path = processed.join(format!("{archived_name}.result.json"));
    atomic_write_text(&result_path, result_json)?;
    Ok(())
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

        let snap = write_snapshot_to_dir(&base, "v1.6_里程碑", "{\"ok\":true}").unwrap();
        let list = list_snapshots_in_dir(&base).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].file_name, snap.file_name);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn agent_bridge_mailbox_roundtrip() {
        let base = temp_test_dir("bridge");
        let bridge_path = init_agent_bridge_dir(&base, "{\"v\":1}", "# Protocol").unwrap();
        assert!(Path::new(&bridge_path).join("state.json").exists());
        assert!(Path::new(&bridge_path).join("PROTOCOL.md").exists());

        write_agent_bridge_state_file(&base, "{\"v\":2}").unwrap();
        assert_eq!(
            fs::read_to_string(base.join(AGENT_BRIDGE_DIR).join("state.json")).unwrap(),
            "{\"v\":2}"
        );

        let cmd_file = base
            .join(AGENT_BRIDGE_DIR)
            .join(AGENT_BRIDGE_INBOX)
            .join("001_patch.json");
        fs::write(&cmd_file, "{\"patch\":{\"auto_layout\":\"LR\"}}").unwrap();
        // 刚落盘的文件在默认 settle 窗口内被跳过，防止读到半截 JSON
        assert!(poll_agent_bridge_inbox_dir(&base).unwrap().is_empty());
        // 稳定后（settle_ms = 0）可正常读出
        let polled = poll_agent_bridge_inbox_dir_with_settle(&base, 0).unwrap();
        assert_eq!(polled.len(), 1);
        assert_eq!(polled[0].file_name, "001_patch.json");

        assert!(complete_agent_bridge_cmd(&base, "../evil.json", "{}").is_err());
        complete_agent_bridge_cmd(&base, "001_patch.json", "{\"ok\":true}").unwrap();
        assert!(!cmd_file.exists());
        assert!(poll_agent_bridge_inbox_dir_with_settle(&base, 0).unwrap().is_empty());

        let processed_entries: Vec<_> = fs::read_dir(base.join(AGENT_BRIDGE_DIR).join(AGENT_BRIDGE_PROCESSED))
            .unwrap()
            .collect();
        assert_eq!(processed_entries.len(), 2);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn authorized_dirs_only_allow_registered_paths() {
        let base = temp_test_dir("auth");
        let other = temp_test_dir("auth_other");
        let auth = AuthorizedDirs::default();
        assert!(auth.ensure(base.to_str().unwrap()).is_err());
        auth.authorize(&base);
        assert!(auth.ensure(base.to_str().unwrap()).is_ok());
        assert!(auth.ensure(other.to_str().unwrap()).is_err());
        assert!(auth.ensure("Z:/definitely/not/exist/koka").is_err());
        let _ = fs::remove_dir_all(&base);
        let _ = fs::remove_dir_all(&other);
    }

    #[test]
    fn project_write_keeps_previous_backup() {
        let base = temp_test_dir("backup");
        write_project_with_backup(&base, "{\"v\":1}").unwrap();
        assert!(!base.join(PROJECT_BACKUP_FILE).exists());
        write_project_with_backup(&base, "{\"v\":2}").unwrap();
        assert_eq!(fs::read_to_string(base.join(PROJECT_FILE)).unwrap(), "{\"v\":2}");
        assert_eq!(fs::read_to_string(base.join(PROJECT_BACKUP_FILE)).unwrap(), "{\"v\":1}");
        let leftovers = fs::read_dir(&base)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .count();
        assert_eq!(leftovers, 0);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn agent_inbox_skips_oversized_files() {
        let base = temp_test_dir("bridge_big");
        init_agent_bridge_dir(&base, "{}", "#").unwrap();
        let inbox = base.join(AGENT_BRIDGE_DIR).join(AGENT_BRIDGE_INBOX);
        fs::write(inbox.join("big.json"), vec![b' '; (AGENT_BRIDGE_MAX_FILE_BYTES + 1) as usize]).unwrap();
        fs::write(inbox.join("ok.json"), "{}").unwrap();
        let polled = poll_agent_bridge_inbox_dir_with_settle(&base, 0).unwrap();
        assert_eq!(polled.len(), 1);
        assert_eq!(polled[0].file_name, "ok.json");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn app_settings_defaults_close_to_tray_on_legacy_json() {
        let legacy = r#"{"lastProjectDir":"C:/demo"}"#;
        let parsed: AppSettings = serde_json::from_str(legacy).unwrap();
        assert_eq!(parsed.last_project_dir.as_deref(), Some("C:/demo"));
        assert!(parsed.close_to_tray);

        let explicit_off = r#"{"lastProjectDir":null,"closeToTray":false}"#;
        let parsed_off: AppSettings = serde_json::from_str(explicit_off).unwrap();
        assert!(!parsed_off.close_to_tray);
        assert!(parsed_off.recent_projects.is_empty());
        assert!(parsed_off.authorized_engine_files.is_empty());
    }

    #[test]
    fn recent_projects_dedup_order_and_limit() {
        let mut list = Vec::new();
        for i in 1..=12 {
            upsert_recent_project_list(
                &mut list,
                &format!("C:\\Projects\\Game{i}\\"),
                &format!("项目 {i}"),
                i as u128 * 100,
                MAX_RECENT_PROJECTS,
            );
        }
        assert_eq!(list.len(), MAX_RECENT_PROJECTS);
        assert_eq!(list[0].path, "C:\\Projects\\Game12");
        assert_eq!(list[0].name, "项目 12");

        // 大小写或正反斜杠不同的同一目录应去重并置顶
        upsert_recent_project_list(
            &mut list,
            "c:/projects/game5",
            "项目 5 重命名",
            9999,
            MAX_RECENT_PROJECTS,
        );
        assert_eq!(list.len(), MAX_RECENT_PROJECTS);
        assert_eq!(list[0].name, "项目 5 重命名");
        assert_eq!(
            list.iter()
                .filter(|x| normalize_dir_compare_key(&x.path) == "c:/projects/game5")
                .count(),
            1
        );

        remove_recent_project_from_list(&mut list, "C:\\Projects\\Game5");
        assert_eq!(list.len(), MAX_RECENT_PROJECTS - 1);
    }

    #[test]
    fn engine_table_binding_allows_project_relative_and_authorized_external_with_backup() {
        let proj = temp_test_dir("engine_proj");
        let ext_dir = temp_test_dir("engine_ext");
        let auth = AuthorizedDirs::default();
        auth.authorize(&proj);

        // 1. 拒绝非 .json/.csv 后缀与路径逃逸
        assert!(auth
            .resolve_engine_table_path(proj.to_str(), "data/evil.exe")
            .is_err());
        assert!(auth
            .resolve_engine_table_path(proj.to_str(), "../engine_ext/skills.json")
            .is_err());

        // 2. 项目内部安全相对路径可直接新建写入并自动生成 .bak
        let rel_target = auth
            .resolve_engine_table_path(proj.to_str(), "data/skills.json")
            .unwrap();
        write_engine_table_with_backup(&rel_target, "[{\"id\":\"slash\",\"dmg\":30}]").unwrap();
        assert!(!proj.join("data/skills.json.bak").exists());
        write_engine_table_with_backup(&rel_target, "[{\"id\":\"slash\",\"dmg\":45}]").unwrap();
        assert_eq!(
            fs::read_to_string(proj.join("data/skills.json.bak")).unwrap(),
            "[{\"id\":\"slash\",\"dmg\":30}]"
        );
        assert_eq!(
            format_engine_binding_path(proj.to_str(), &rel_target),
            "data/skills.json"
        );

        // 3. 外部引擎目录文件经授权后可跨目录读写
        let ext_file = ext_dir.join("monsters.json");
        fs::write(&ext_file, "{\"slime\":10}").unwrap();
        assert!(auth
            .resolve_engine_table_path(proj.to_str(), ext_file.to_str().unwrap())
            .is_err());
        auth.authorize_engine_file(&ext_file).unwrap();
        let resolved_ext = auth
            .resolve_engine_table_path(proj.to_str(), ext_file.to_str().unwrap())
            .unwrap();
        assert_eq!(resolved_ext, ext_file);

        let _ = fs::remove_dir_all(&proj);
        let _ = fs::remove_dir_all(&ext_dir);
    }
}
