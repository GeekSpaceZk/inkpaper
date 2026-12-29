use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

const IGNORED_DIRS: &[&str] = &["node_modules", ".git", ".DS_Store", "dist", "assets"];

#[derive(Default)]
struct ScopeState {
    authorized_root: Option<PathBuf>,
    allowed_single_files: HashSet<PathBuf>,
}

struct AppState {
    scope: Mutex<ScopeState>,
    has_unsaved: Mutex<bool>,
    force_close: Mutex<bool>,
    pending_files: Mutex<Vec<String>>,
    ai_tasks: Arc<Mutex<HashMap<String, JoinHandle<()>>>>,
    http: reqwest::Client,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            scope: Mutex::new(ScopeState::default()),
            has_unsaved: Mutex::new(false),
            force_close: Mutex::new(false),
            pending_files: Mutex::new(Vec::new()),
            ai_tasks: Arc::new(Mutex::new(HashMap::new())),
            http: reqwest::Client::new(),
        }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct FileEntry {
    name: String,
    file_path: String,
    relative_path: String,
    kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    content: Option<String>,
    updated_at: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpResult {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    updated_at: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CreateResult {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    file_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RenameResult {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    new_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Serialize)]
struct ImageResult {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    src: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AiTestResult {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    latency_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct AiApiConfig {
    #[serde(default)]
    enabled: bool,
    provider: Option<String>,
    base_url: Option<String>,
    api_key: Option<String>,
    model: Option<String>,
}

#[derive(Deserialize, Default)]
struct ChatTurn {
    #[serde(default)]
    role: String,
    #[serde(default)]
    content: String,
}

#[derive(Deserialize, Default)]
struct AnnotationInput {
    #[serde(default)]
    quote: String,
    #[serde(default)]
    comment: String,
    #[serde(default)]
    resolved: bool,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ImageInput {
    data_url: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct AiChatPayload {
    #[serde(default)]
    messages: Vec<ChatTurn>,
    document_title: Option<String>,
    document_content: Option<String>,
    selected_text: Option<String>,
    #[serde(default)]
    annotations: Vec<AnnotationInput>,
    #[serde(default)]
    images: Vec<ImageInput>,
    speed: Option<String>,
    permission: Option<String>,
    ai_config: Option<AiApiConfig>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn modified_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or_else(now_ms)
}

fn is_markdown_path(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()).map(|s| s.to_ascii_lowercase()).as_deref(),
        Some("md" | "markdown" | "txt")
    )
}

fn extract_markdown_paths<I>(args: I) -> Vec<String>
where
    I: IntoIterator<Item = String>,
{
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    for arg in args.into_iter().skip(1) {
        let trimmed = arg.trim();
        if trimmed.is_empty() || trimmed.starts_with('-') {
            continue;
        }
        let path = Path::new(trimmed);
        if path.is_file() && is_markdown_path(path) {
            let norm = normalize_path(path);
            if seen.insert(norm) {
                result.push(trimmed.to_string());
            }
        }
    }
    result
}

#[tauri::command]
fn take_pending_files(state: State<AppState>) -> Vec<String> {
    if let Ok(mut pending) = state.pending_files.lock() {
        std::mem::take(&mut *pending)
    } else {
        Vec::new()
    }
}

fn sanitize_name(name: &str) -> String {
    let base = Path::new(name.trim())
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("untitled");
    base.chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if (c as u32) < 0x20 => '_',
            c => c,
        })
        .collect()
}

fn normalize_path(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

fn is_within_scope(scope: &ScopeState, target: &Path) -> bool {
    let resolved = normalize_path(target);
    if scope.allowed_single_files.contains(&resolved) {
        return true;
    }
    if let Some(root) = &scope.authorized_root {
        let root_norm = normalize_path(root);
        return resolved == root_norm || resolved.starts_with(&root_norm);
    }
    false
}

fn scan_directory(dir: &Path, root: &Path) -> Vec<FileEntry> {
    let mut entries = Vec::new();
    let Ok(read_dir) = fs::read_dir(dir) else {
        return entries;
    };

    for item in read_dir.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let path = item.path();
        let Ok(file_type) = item.file_type() else {
            continue;
        };
        let relative = path
            .strip_prefix(root)
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|_| name.clone());

        if file_type.is_dir() {
            if IGNORED_DIRS.contains(&name.as_str()) {
                continue;
            }
            entries.push(FileEntry {
                name,
                file_path: path.to_string_lossy().to_string(),
                relative_path: relative,
                kind: "folder".to_string(),
                content: None,
                updated_at: modified_ms(&path),
            });
            entries.extend(scan_directory(&path, root));
        } else if file_type.is_file() && is_markdown_path(&path) {
            let content = fs::read_to_string(&path).unwrap_or_default();
            entries.push(FileEntry {
                name,
                file_path: path.to_string_lossy().to_string(),
                relative_path: relative,
                kind: "file".to_string(),
                content: Some(content),
                updated_at: modified_ms(&path),
            });
        }
    }
    entries
}

#[tauri::command]
fn open_folder(root_path: String, state: State<AppState>) -> Vec<FileEntry> {
    let root = PathBuf::from(&root_path);
    if let Ok(mut scope) = state.scope.lock() {
        scope.authorized_root = Some(root.clone());
    }
    scan_directory(&root, &root)
}

#[tauri::command]
fn open_file(file_path: String, state: State<AppState>) -> Result<FileEntry, String> {
    let path = PathBuf::from(&file_path);
    let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "untitled.md".to_string());
    if let Ok(mut scope) = state.scope.lock() {
        scope.allowed_single_files.insert(normalize_path(&path));
    }
    Ok(FileEntry {
        relative_path: name.clone(),
        name,
        file_path: path.to_string_lossy().to_string(),
        kind: "file".to_string(),
        content: Some(content),
        updated_at: modified_ms(&path),
    })
}

#[tauri::command]
fn read_folder(root_path: String, state: State<AppState>) -> Vec<FileEntry> {
    let target = PathBuf::from(&root_path);
    let root_opt = state
        .scope
        .lock()
        .ok()
        .filter(|s| is_within_scope(s, &target))
        .and_then(|s| s.authorized_root.clone());
    if let Some(root) = root_opt {
        scan_directory(&target, &root)
    } else {
        Vec::new()
    }
}

#[tauri::command]
fn write_file(file_path: String, content: String, state: State<AppState>) -> OpResult {
    let target = PathBuf::from(&file_path);
    let allowed = state
        .scope
        .lock()
        .map(|s| is_within_scope(&s, &target))
        .unwrap_or(false);
    if !allowed || !is_markdown_path(&target) {
        return OpResult {
            ok: false,
            updated_at: None,
            error: Some("无权写入该路径".to_string()),
        };
    }
    match fs::write(&target, content) {
        Ok(()) => OpResult {
            ok: true,
            updated_at: Some(modified_ms(&target)),
            error: None,
        },
        Err(e) => OpResult {
            ok: false,
            updated_at: None,
            error: Some(e.to_string()),
        },
    }
}

#[tauri::command]
fn create_file(
    dir_path: String,
    name: String,
    content: String,
    state: State<AppState>,
) -> CreateResult {
    let dir = PathBuf::from(&dir_path);
    let allowed = state
        .scope
        .lock()
        .map(|s| is_within_scope(&s, &dir))
        .unwrap_or(false);
    if !allowed {
        return CreateResult {
            ok: false,
            file_path: None,
            error: Some("目标目录未授权".to_string()),
        };
    }
    let safe = sanitize_name(&name);
    let file_name = if is_markdown_path(Path::new(&safe)) {
        safe
    } else {
        format!("{safe}.md")
    };
    let target = dir.join(file_name);
    if target.exists() {
        return CreateResult {
            ok: false,
            file_path: None,
            error: Some("同名文件已存在".to_string()),
        };
    }
    match fs::write(&target, content) {
        Ok(()) => CreateResult {
            ok: true,
            file_path: Some(target.to_string_lossy().to_string()),
            error: None,
        },
        Err(e) => CreateResult {
            ok: false,
            file_path: None,
            error: Some(e.to_string()),
        },
    }
}

#[tauri::command]
fn create_folder(dir_path: String, name: String, state: State<AppState>) -> CreateResult {
    let dir = PathBuf::from(&dir_path);
    let allowed = state
        .scope
        .lock()
        .map(|s| is_within_scope(&s, &dir))
        .unwrap_or(false);
    if !allowed {
        return CreateResult {
            ok: false,
            file_path: None,
            error: Some("目标目录未授权".to_string()),
        };
    }
    let target = dir.join(sanitize_name(&name));
    match fs::create_dir_all(&target) {
        Ok(()) => CreateResult {
            ok: true,
            file_path: Some(target.to_string_lossy().to_string()),
            error: None,
        },
        Err(e) => CreateResult {
            ok: false,
            file_path: None,
            error: Some(e.to_string()),
        },
    }
}

#[tauri::command]
fn rename_path(old_path: String, new_name: String, state: State<AppState>) -> RenameResult {
    let old = PathBuf::from(&old_path);
    let allowed = state
        .scope
        .lock()
        .map(|s| {
            let is_root = s
                .authorized_root
                .as_ref()
                .map(|r| normalize_path(r) == normalize_path(&old))
                .unwrap_or(false);
            is_within_scope(&s, &old) && !is_root
        })
        .unwrap_or(false);
    if !allowed {
        return RenameResult {
            ok: false,
            new_path: None,
            error: Some("无权重命名该路径".to_string()),
        };
    }
    let Some(parent) = old.parent() else {
        return RenameResult {
            ok: false,
            new_path: None,
            error: Some("无效路径".to_string()),
        };
    };
    let next = parent.join(sanitize_name(&new_name));
    match fs::rename(&old, &next) {
        Ok(()) => RenameResult {
            ok: true,
            new_path: Some(next.to_string_lossy().to_string()),
            error: None,
        },
        Err(e) => RenameResult {
            ok: false,
            new_path: None,
            error: Some(e.to_string()),
        },
    }
}

#[tauri::command]
fn delete_path(target_path: String, state: State<AppState>) -> OpResult {
    let target = PathBuf::from(&target_path);
    let allowed = state
        .scope
        .lock()
        .map(|s| {
            let is_root = s
                .authorized_root
                .as_ref()
                .map(|r| normalize_path(r) == normalize_path(&target))
                .unwrap_or(false);
            is_within_scope(&s, &target) && !is_root
        })
        .unwrap_or(false);
    if !allowed {
        return OpResult {
            ok: false,
            updated_at: None,
            error: Some("无权删除该路径".to_string()),
        };
    }
    let res = if target.is_dir() {
        fs::remove_dir_all(&target)
    } else {
        fs::remove_file(&target)
    };
    match res {
        Ok(()) => OpResult {
            ok: true,
            updated_at: None,
            error: None,
        },
        Err(e) => OpResult {
            ok: false,
            updated_at: None,
            error: Some(e.to_string()),
        },
    }
}

#[tauri::command]
fn save_image(
    app: AppHandle,
    doc_file_path: Option<String>,
    base64_data: String,
    mime_type: String,
    file_name: Option<String>,
    state: State<AppState>,
) -> ImageResult {
    let ext = match mime_type.as_str() {
        "image/png" => ".png",
        "image/jpeg" => ".jpg",
        "image/webp" => ".webp",
        "image/gif" => ".gif",
        "image/svg+xml" => ".svg",
        _ => file_name
            .as_deref()
            .and_then(|n| Path::new(n).extension())
            .and_then(|e| e.to_str())
            .map(|e| {
                if e.eq_ignore_ascii_case("jpg") || e.eq_ignore_ascii_case("jpeg") {
                    ".jpg"
                } else {
                    ".png"
                }
            })
            .unwrap_or(".png"),
    };

    let bytes = match BASE64.decode(base64_data.trim()) {
        Ok(b) => b,
        Err(e) => {
            return ImageResult {
                ok: false,
                src: None,
                error: Some(e.to_string()),
            }
        }
    };

    let filename = format!("img_{}{}", now_ms(), ext);
    let assets_dir = doc_file_path
        .map(PathBuf::from)
        .filter(|p| {
            state
                .scope
                .lock()
                .map(|s| is_within_scope(&s, p))
                .unwrap_or(false)
        })
        .and_then(|p| p.parent().map(|d| d.join("assets")))
        .unwrap_or_else(|| {
            app.path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir())
                .join("assets")
        });

    if let Err(e) = fs::create_dir_all(&assets_dir) {
        return ImageResult {
            ok: false,
            src: None,
            error: Some(e.to_string()),
        };
    }

    let target = assets_dir.join(&filename);
    if let Err(e) = fs::write(&target, &bytes) {
        return ImageResult {
            ok: false,
            src: None,
            error: Some(e.to_string()),
        };
    }

    ImageResult {
        ok: true,
        src: Some(format!("assets/{filename}")),
        error: None,
    }
}

#[tauri::command]
fn read_local_image(
    doc_file_path: String,
    relative_src: String,
    state: State<AppState>,
) -> ImageResult {
    let doc_path = PathBuf::from(&doc_file_path);
    let Some(doc_dir) = doc_path.parent() else {
        return ImageResult {
            ok: false,
            src: None,
            error: None,
        };
    };

    let clean_raw = relative_src
        .trim()
        .split('#')
        .next()
        .unwrap_or("")
        .split('?')
        .next()
        .unwrap_or("");
    let decoded = urlencoding::decode(clean_raw)
        .map(|s| s.into_owned())
        .unwrap_or_else(|_| clean_raw.to_string());

    let resolved = doc_dir.join(&decoded);
    let allowed = state
        .scope
        .lock()
        .map(|s| is_within_scope(&s, &resolved))
        .unwrap_or(false);
    if !allowed || !resolved.is_file() {
        return ImageResult {
            ok: false,
            src: None,
            error: None,
        };
    }

    let mime = match resolved
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        Some("svg") => "image/svg+xml",
        Some("bmp") => "image/bmp",
        Some("avif") => "image/avif",
        _ => {
            return ImageResult {
                ok: false,
                src: None,
                error: None,
            }
        }
    };

    match fs::read(&resolved) {
        Ok(bytes) => ImageResult {
            ok: true,
            src: Some(format!("data:{mime};base64,{}", BASE64.encode(bytes))),
            error: None,
        },
        Err(e) => ImageResult {
            ok: false,
            src: None,
            error: Some(e.to_string()),
        },
    }
}

#[tauri::command]
fn write_export_file(file_path: String, content: String) -> CreateResult {
    match fs::write(&file_path, content) {
        Ok(()) => CreateResult {
            ok: true,
            file_path: Some(file_path),
            error: None,
        },
        Err(e) => CreateResult {
            ok: false,
            file_path: None,
            error: Some(e.to_string()),
        },
    }
}

#[tauri::command]
fn window_control(window: WebviewWindow, action: String) {
    match action.as_str() {
        "minimize" => {
            let _ = window.minimize();
        }
        "maximize" => {
            if window.is_maximized().unwrap_or(false) {
                let _ = window.unmaximize();
            } else {
                let _ = window.maximize();
            }
        }
        "close" => {
            let _ = window.close();
        }
        _ => {}
    }
}

#[tauri::command]
fn set_unsaved_state(dirty: bool, state: State<AppState>) {
    if let Ok(mut flag) = state.has_unsaved.lock() {
        *flag = dirty;
    }
}

#[tauri::command]
fn confirm_close(window: WebviewWindow, state: State<AppState>) {
    if let Ok(mut force) = state.force_close.lock() {
        *force = true;
    }
    let _ = window.close();
}

fn normalize_base_url(url: &str, fallback: &str) -> String {
    let trimmed = url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.to_string()
    }
}

fn resolve_openai_endpoint(base_url: &str) -> String {
    let base = normalize_base_url(base_url, "https://api.openai.com/v1");
    if base.ends_with("/chat/completions") {
        base
    } else {
        format!("{base}/chat/completions")
    }
}

fn resolve_anthropic_endpoint(base_url: &str) -> String {
    let base = normalize_base_url(base_url, "https://api.anthropic.com");
    if base.ends_with("/messages") {
        base
    } else if base.ends_with("/v1") {
        format!("{base}/messages")
    } else {
        format!("{base}/v1/messages")
    }
}

fn parse_data_url(data_url: &str) -> Option<(String, String)> {
    let rest = data_url.strip_prefix("data:")?;
    let (meta, data) = rest.split_once(";base64,")?;
    Some((meta.to_string(), data.to_string()))
}

fn build_system_instruction(permission: &str, speed: &str) -> String {
    let mut parts = vec![
        "你是「知页 AI」，内嵌在知页 InkPaper Markdown 编辑器中的中文写作与文档助手。",
        "请始终使用清晰、克制、专业的中文（如果文档是英文或用户用英文提问，则跟随用户语言），输出结构良好的 Markdown。",
        "回答紧扣用户提供的当前文档、选中片段与批注内容；不要编造文档中不存在的事实。",
    ];
    if permission == "editable" {
        parts.push(
            "当前权限为「允许改写正文」：当用户要求修改、改写、替换、删除、扩写或纠错文档内容时，请务必使用以下标记格式输出实际修改内容，客户端会自动应用到编辑器：\n- 局部修改（尤其是用户引用了某段文字或只改一句话时，必须优先使用局部替换）：\n<<<REPLACE>>>\n要替换的原文（必须与当前文档 Markdown 正文完全一致）\n<<<WITH>>>\n修改后的 Markdown 内容\n<<<END>>>\n- 仅当用户明确要求润色或重写整篇文档时，使用：\n<<<REPLACE_ALL>>>\n修改后的完整 Markdown 正文\n<<<END>>>\n可在标记块之外用一两句话简短说明改动；如果用户只是提问分析而不是要求修改正文，则正常回答即可，不要输出标记块。",
        );
    } else {
        parts.push(
            "当前权限为「只读问答」：请专注于分析、总结、答疑、校对与建议，清晰列出问题位置和改进方向。",
        );
    }
    if speed == "deep" {
        parts.push(
            "当前模式为「深度思考」：请先充分推敲逻辑结构、事实一致性与表达细节，再给出严谨、深入、层次分明的回答。",
        );
    } else {
        parts.push(
            "当前模式为「轻量回复」：请简洁直接地给出重点和结论，避免不必要的铺陈。",
        );
    }
    parts.join("\n")
}

fn format_ai_error(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    if lower.contains("api_key_invalid")
        || lower.contains("api key not valid")
        || lower.contains("invalid x-api-key")
        || lower.contains("401")
    {
        return "API 密钥无效或未配置，请在偏好设置 > 大模型 API 设置中检查密钥。".to_string();
    }
    if lower.contains("permission_denied") || lower.contains("403") {
        return "API 访问被拒绝，请检查密钥权限或接口地址。".to_string();
    }
    if lower.contains("resource_exhausted") || lower.contains("429") || lower.contains("quota") {
        return "当前调用配额已达上限，请稍后重试或切换其他模型。".to_string();
    }
    if raw.chars().count() > 220 {
        format!("{}…", raw.chars().take(220).collect::<String>())
    } else {
        raw.to_string()
    }
}

#[tauri::command]
async fn ai_test(ai_config: AiApiConfig, state: State<'_, AppState>) -> Result<AiTestResult, String> {
    let api_key = ai_config.api_key.unwrap_or_default().trim().to_string();
    if api_key.is_empty() {
        return Ok(AiTestResult {
            ok: false,
            latency_ms: None,
            error: Some("请先填写 API Key。".to_string()),
        });
    }
    let provider = ai_config.provider.unwrap_or_else(|| "openai".to_string());
    let base_url = ai_config.base_url.unwrap_or_default();
    let model = ai_config.model.unwrap_or_default().trim().to_string();
    let start = Instant::now();

    let resp_result = match provider.as_str() {
        "anthropic" => {
            let endpoint = resolve_anthropic_endpoint(&base_url);
            let m = if model.is_empty() {
                "claude-3-5-sonnet-latest"
            } else {
                &model
            };
            state
                .http
                .post(endpoint)
                .header("x-api-key", &api_key)
                .header("anthropic-version", "2023-06-01")
                .json(&json!({
                    "model": m,
                    "max_tokens": 8,
                    "messages": [{ "role": "user", "content": "ping" }]
                }))
                .send()
                .await
        }
        "gemini" => {
            let base = normalize_base_url(&base_url, "https://generativelanguage.googleapis.com");
            let m = if model.is_empty() {
                "gemini-2.5-flash"
            } else {
                &model
            };
            let endpoint = format!(
                "{base}/v1beta/models/{}:generateContent?key={}",
                urlencoding::encode(m),
                urlencoding::encode(&api_key)
            );
            state
                .http
                .post(endpoint)
                .json(&json!({
                    "contents": [{ "role": "user", "parts": [{ "text": "ping" }] }]
                }))
                .send()
                .await
        }
        _ => {
            let endpoint = resolve_openai_endpoint(&base_url);
            let m = if model.is_empty() {
                "gpt-4o-mini"
            } else {
                &model
            };
            state
                .http
                .post(endpoint)
                .bearer_auth(&api_key)
                .json(&json!({
                    "model": m,
                    "max_tokens": 8,
                    "messages": [{ "role": "user", "content": "ping" }]
                }))
                .send()
                .await
        }
    };

    match resp_result {
        Ok(resp) if resp.status().is_success() => Ok(AiTestResult {
            ok: true,
            latency_ms: Some(start.elapsed().as_millis() as u64),
            error: None,
        }),
        Ok(resp) => {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            let detail = if text.is_empty() {
                format!("HTTP {status}")
            } else {
                format!("HTTP {status}: {}", text.chars().take(160).collect::<String>())
            };
            Ok(AiTestResult {
                ok: false,
                latency_ms: None,
                error: Some(format_ai_error(&detail)),
            })
        }
        Err(e) => Ok(AiTestResult {
            ok: false,
            latency_ms: None,
            error: Some(format_ai_error(&e.to_string())),
        }),
    }
}

fn emit_ai(app: &AppHandle, request_id: &str, payload: Value) {
    let mut obj = match payload {
        Value::Object(m) => m,
        _ => serde_json::Map::new(),
    };
    obj.insert("requestId".to_string(), json!(request_id));
    let _ = app.emit("ai-chat-event", Value::Object(obj));
}

#[tauri::command]
fn ai_chat_abort(request_id: String, state: State<AppState>) {
    if let Ok(mut tasks) = state.ai_tasks.lock() {
        if let Some(handle) = tasks.remove(&request_id) {
            handle.abort();
        }
    }
}

#[tauri::command]
fn ai_chat_start(
    app: AppHandle,
    request_id: String,
    payload: AiChatPayload,
    state: State<AppState>,
) {
    let Some(custom_cfg) = payload.ai_config.filter(|c| c.enabled) else {
        emit_ai(
            &app,
            &request_id,
            json!({
                "type": "error",
                "message": "请先在「偏好设置 → 大模型 API 设置」中开启并填写 API Key。"
            }),
        );
        return;
    };

    let api_key = custom_cfg.api_key.unwrap_or_default().trim().to_string();
    if api_key.is_empty() {
        emit_ai(
            &app,
            &request_id,
            json!({
                "type": "error",
                "message": "请先在「偏好设置 → 大模型 API 设置」中开启并填写 API Key。"
            }),
        );
        return;
    }

    let Some(last_user) = payload
        .messages
        .iter()
        .rev()
        .find(|m| m.role == "user" && !m.content.trim().is_empty())
    else {
        emit_ai(
            &app,
            &request_id,
            json!({ "type": "error", "message": "请输入要询问的内容。" }),
        );
        return;
    };

    let permission = if payload.permission.as_deref() == Some("editable") {
        "editable"
    } else {
        "readonly"
    };
    let speed = if payload.speed.as_deref() == Some("deep") {
        "deep"
    } else {
        "fast"
    };
    let system_instruction = build_system_instruction(permission, speed);

    let mut context_parts = Vec::new();
    if let Some(title) = payload.document_title.filter(|s| !s.is_empty()) {
        context_parts.push(format!("【当前文档标题】{title}"));
    }
    if let Some(doc) = payload.document_content.filter(|s| !s.trim().is_empty()) {
        let trimmed: String = doc.chars().take(28000).collect();
        context_parts.push(format!("【当前文档正文（Markdown）】\n{trimmed}"));
    }
    if let Some(sel) = payload.selected_text.filter(|s| !s.trim().is_empty()) {
        let trimmed: String = sel.chars().take(6000).collect();
        context_parts.push(format!("【用户当前选中/引用的片段】\n{trimmed}"));
    }
    if !payload.annotations.is_empty() {
        let notes: Vec<String> = payload
            .annotations
            .iter()
            .take(30)
            .enumerate()
            .map(|(i, a)| {
                let status = if a.resolved { "已解决" } else { "未解决" };
                format!("{}. [{}] 原文：“{}” | 批注：{}", i + 1, status, a.quote, a.comment)
            })
            .collect();
        context_parts.push(format!("【文档高亮批注列表】\n{}", notes.join("\n")));
    }

    let history_len = payload.messages.len().saturating_sub(1);
    let history_lines: Vec<String> = payload.messages[..history_len]
        .iter()
        .rev()
        .take(12)
        .rev()
        .map(|m| {
            let label = if m.role == "user" { "用户" } else { "知页 AI" };
            format!("{label}：{}", m.content)
        })
        .collect();

    let mut sections = Vec::new();
    if !context_parts.is_empty() {
        sections.push(context_parts.join("\n\n"));
    }
    if !history_lines.is_empty() {
        sections.push(format!("【此前对话】\n{}", history_lines.join("\n\n")));
    }
    sections.push(format!("【当前请求】\n{}", last_user.content));
    let joined_prompt = sections.join("\n\n---\n\n");

    let provider = custom_cfg.provider.unwrap_or_else(|| "openai".to_string());
    let base_url = custom_cfg.base_url.unwrap_or_default();
    let model = custom_cfg.model.unwrap_or_default().trim().to_string();
    let images: Vec<String> = payload
        .images
        .into_iter()
        .filter_map(|i| i.data_url)
        .filter(|u| u.starts_with("data:image/"))
        .collect();
    let is_deep = speed == "deep";
    let http = state.http.clone();
    let tasks = Arc::clone(&state.ai_tasks);
    let req_id_task = request_id.clone();
    let app_task = app.clone();

    let handle = tauri::async_runtime::spawn(async move {
        let result: Result<(), String> = async {
            let resp = match provider.as_str() {
                "anthropic" => {
                    let endpoint = resolve_anthropic_endpoint(&base_url);
                    let m = if model.is_empty() {
                        "claude-3-5-sonnet-latest"
                    } else {
                        &model
                    };
                    let user_content = if images.is_empty() {
                        json!(joined_prompt)
                    } else {
                        let mut blocks = Vec::new();
                        for url in &images {
                            if let Some((mime, data)) = parse_data_url(url) {
                                blocks.push(json!({
                                    "type": "image",
                                    "source": { "type": "base64", "media_type": mime, "data": data }
                                }));
                            }
                        }
                        blocks.push(json!({ "type": "text", "text": joined_prompt }));
                        Value::Array(blocks)
                    };
                    let mut body = json!({
                        "model": m,
                        "max_tokens": 4096,
                        "stream": true,
                        "system": system_instruction,
                        "messages": [{ "role": "user", "content": user_content }]
                    });
                    if is_deep {
                        body["thinking"] = json!({ "type": "enabled", "budget_tokens": 2048 });
                    }
                    let mut r = http
                        .post(&endpoint)
                        .header("x-api-key", &api_key)
                        .header("anthropic-version", "2023-06-01")
                        .json(&body)
                        .send()
                        .await
                        .map_err(|e| e.to_string())?;
                    if r.status().as_u16() == 400 && is_deep {
                        let err_txt = r.text().await.unwrap_or_default();
                        if err_txt.to_ascii_lowercase().contains("thinking") {
                            body.as_object_mut().unwrap().remove("thinking");
                            r = http
                                .post(&endpoint)
                                .header("x-api-key", &api_key)
                                .header("anthropic-version", "2023-06-01")
                                .json(&body)
                                .send()
                                .await
                                .map_err(|e| e.to_string())?;
                        } else {
                            return Err(format!("HTTP 400: {err_txt}"));
                        }
                    }
                    r
                }
                "gemini" => {
                    let base =
                        normalize_base_url(&base_url, "https://generativelanguage.googleapis.com");
                    let m = if model.is_empty() {
                        "gemini-2.5-flash"
                    } else {
                        &model
                    };
                    let endpoint = format!(
                        "{base}/v1beta/models/{}:streamGenerateContent?alt=sse&key={}",
                        urlencoding::encode(m),
                        urlencoding::encode(&api_key)
                    );
                    let mut parts = vec![json!({ "text": joined_prompt })];
                    for url in &images {
                        if let Some((mime, data)) = parse_data_url(url) {
                            parts.push(json!({ "inlineData": { "mimeType": mime, "data": data } }));
                        }
                    }
                    let mut body = json!({
                        "systemInstruction": { "parts": [{ "text": system_instruction }] },
                        "contents": [{ "role": "user", "parts": parts }],
                        "generationConfig": {
                            "thinkingConfig": { "thinkingBudget": if is_deep { 2048 } else { 0 } }
                        }
                    });
                    let mut r = http
                        .post(&endpoint)
                        .json(&body)
                        .send()
                        .await
                        .map_err(|e| e.to_string())?;
                    if r.status().as_u16() == 400 {
                        let err_txt = r.text().await.unwrap_or_default();
                        if err_txt.to_ascii_lowercase().contains("thinking") {
                            body.as_object_mut().unwrap().remove("generationConfig");
                            r = http
                                .post(&endpoint)
                                .json(&body)
                                .send()
                                .await
                                .map_err(|e| e.to_string())?;
                        } else {
                            return Err(format!("HTTP 400: {err_txt}"));
                        }
                    }
                    r
                }
                _ => {
                    let endpoint = resolve_openai_endpoint(&base_url);
                    let m = if model.is_empty() {
                        "gpt-4o-mini"
                    } else {
                        &model
                    };
                    let user_content = if images.is_empty() {
                        json!(joined_prompt)
                    } else {
                        let mut blocks = vec![json!({ "type": "text", "text": joined_prompt })];
                        for url in &images {
                            blocks.push(json!({
                                "type": "image_url",
                                "image_url": { "url": url }
                            }));
                        }
                        Value::Array(blocks)
                    };
                    let lower_m = m.to_ascii_lowercase();
                    let is_reasoning = lower_m.starts_with("o1")
                        || lower_m.starts_with("o3")
                        || lower_m.starts_with("o4")
                        || lower_m.starts_with("gpt-5")
                        || lower_m.contains("reasoner")
                        || lower_m.contains("r1")
                        || lower_m.contains("thinking");
                    let mut body = json!({
                        "model": m,
                        "stream": true,
                        "messages": [
                            { "role": "system", "content": system_instruction },
                            { "role": "user", "content": user_content }
                        ]
                    });
                    if is_reasoning {
                        body["reasoning_effort"] = json!(if is_deep { "high" } else { "low" });
                    } else {
                        body["temperature"] = json!(if is_deep { 0.3 } else { 0.7 });
                    }
                    let mut r = http
                        .post(&endpoint)
                        .bearer_auth(&api_key)
                        .json(&body)
                        .send()
                        .await
                        .map_err(|e| e.to_string())?;
                    if r.status().as_u16() == 400 {
                        let err_txt = r.text().await.unwrap_or_default();
                        let lower_err = err_txt.to_ascii_lowercase();
                        if lower_err.contains("reasoning_effort")
                            || lower_err.contains("temperature")
                            || lower_err.contains("unsupported")
                        {
                            if let Some(map) = body.as_object_mut() {
                                map.remove("reasoning_effort");
                                map.remove("temperature");
                            }
                            r = http
                                .post(&endpoint)
                                .bearer_auth(&api_key)
                                .json(&body)
                                .send()
                                .await
                                .map_err(|e| e.to_string())?;
                        } else {
                            return Err(format!("HTTP 400: {err_txt}"));
                        }
                    }
                    r
                }
            };

            if !resp.status().is_success() {
                let status = resp.status();
                let err_txt = resp.text().await.unwrap_or_default();
                return Err(format!(
                    "HTTP {status}{}",
                    if err_txt.is_empty() {
                        String::new()
                    } else {
                        format!(": {}", err_txt.chars().take(180).collect::<String>())
                    }
                ));
            }

            let mut stream = resp.bytes_stream();
            let mut buffer = String::new();
            let process_line = |raw: &str| -> Result<(), String> {
                let line = raw.trim();
                let Some(data) = line.strip_prefix("data:") else {
                    return Ok(());
                };
                let data = data.trim();
                if data.is_empty() || data == "[DONE]" {
                    return Ok(());
                }
                let Ok(parsed) = serde_json::from_str::<Value>(data) else {
                    return Ok(());
                };
                match provider.as_str() {
                    "anthropic" => {
                        if parsed.get("type").and_then(|v| v.as_str()) == Some("error") {
                            if let Some(msg) = parsed
                                .get("error")
                                .and_then(|e| e.get("message"))
                                .and_then(|v| v.as_str())
                            {
                                return Err(msg.to_string());
                            }
                        }
                        if parsed.get("type").and_then(|v| v.as_str())
                            == Some("content_block_delta")
                        {
                            if let Some(text) = parsed
                                .get("delta")
                                .and_then(|d| d.get("text"))
                                .and_then(|v| v.as_str())
                            {
                                emit_ai(&app_task, &req_id_task, json!({ "type": "delta", "text": text }));
                            }
                        }
                    }
                    "gemini" => {
                        if let Some(parts) = parsed
                            .get("candidates")
                            .and_then(|c| c.get(0))
                            .and_then(|c| c.get("content"))
                            .and_then(|c| c.get("parts"))
                            .and_then(|p| p.as_array())
                        {
                            for p in parts {
                                let is_thought =
                                    p.get("thought").and_then(|v| v.as_bool()).unwrap_or(false);
                                if !is_thought {
                                    if let Some(text) = p.get("text").and_then(|v| v.as_str()) {
                                        emit_ai(
                                            &app_task,
                                            &req_id_task,
                                            json!({ "type": "delta", "text": text }),
                                        );
                                    }
                                }
                            }
                        }
                    }
                    _ => {
                        if let Some(msg) = parsed
                            .get("error")
                            .and_then(|e| e.get("message"))
                            .and_then(|v| v.as_str())
                        {
                            return Err(msg.to_string());
                        }
                        if let Some(text) = parsed
                            .get("choices")
                            .and_then(|c| c.get(0))
                            .and_then(|c| c.get("delta"))
                            .and_then(|d| d.get("content"))
                            .and_then(|v| v.as_str())
                        {
                            emit_ai(&app_task, &req_id_task, json!({ "type": "delta", "text": text }));
                        }
                    }
                }
                Ok(())
            };

            while let Some(chunk) = stream.next().await {
                let bytes = chunk.map_err(|e| e.to_string())?;
                buffer.push_str(&String::from_utf8_lossy(&bytes));
                while let Some(idx) = buffer.find('\n') {
                    let line = buffer[..idx].to_string();
                    buffer.drain(..=idx);
                    process_line(&line)?;
                }
            }
            if !buffer.trim().is_empty() {
                process_line(&buffer)?;
            }
            Ok(())
        }
        .await;

        if let Ok(mut map) = tasks.lock() {
            map.remove(&req_id_task);
        }

        match result {
            Ok(()) => emit_ai(&app_task, &req_id_task, json!({ "type": "done" })),
            Err(msg) => emit_ai(
                &app_task,
                &req_id_task,
                json!({ "type": "error", "message": format_ai_error(&msg) }),
            ),
        }
    });

    if let Ok(mut tasks) = state.ai_tasks.lock() {
        tasks.insert(request_id, handle);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            let files = extract_markdown_paths(args);
            for file_path in files {
                let _ = app.emit("open-external-file", file_path);
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .manage(AppState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let initial_files = extract_markdown_paths(std::env::args());
            if !initial_files.is_empty() {
                if let Ok(mut pending) = app.state::<AppState>().pending_files.lock() {
                    pending.extend(initial_files);
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let force = state.force_close.lock().map(|v| *v).unwrap_or(false);
                let dirty = state.has_unsaved.lock().map(|v| *v).unwrap_or(false);
                if force || !dirty {
                    return;
                }
                api.prevent_close();
                let win = window.clone();
                tauri::async_runtime::spawn(async move {
                    let save_it = win
                        .dialog()
                        .message("当前未开启「自动保存」，直接退出将丢失未保存的修改。\n是否先保存所有更改再退出？")
                        .title("未保存的更改")
                        .kind(MessageDialogKind::Warning)
                        .buttons(MessageDialogButtons::OkCancelCustom(
                            "保存并退出".to_string(),
                            "不保存退出".to_string(),
                        ))
                        .blocking_show();
                    if save_it {
                        let _ = win.emit("app-save-all-and-close", ());
                    } else {
                        if let Ok(mut f) = win.state::<AppState>().force_close.lock() {
                            *f = true;
                        }
                        let _ = win.close();
                    }
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            open_folder,
            open_file,
            take_pending_files,
            read_folder,
            write_file,
            create_file,
            create_folder,
            rename_path,
            delete_path,
            save_image,
            read_local_image,
            write_export_file,
            window_control,
            set_unsaved_state,
            confirm_close,
            ai_test,
            ai_chat_start,
            ai_chat_abort,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
