use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::State;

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

pub struct AiRuntimeState {
    short_client: reqwest::Client,
    chat_client: reqwest::Client,
    stream_client: reqwest::Client,
    active_streams: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl AiRuntimeState {
    pub fn new() -> Result<Self, String> {
        let short_client = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .map_err(|e| format!("初始化模型列表客户端失败: {e}"))?;
        let chat_client = reqwest::Client::builder()
            .timeout(Duration::from_secs(120))
            .build()
            .map_err(|e| format!("初始化对话客户端失败: {e}"))?;
        let stream_client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(20))
            .build()
            .map_err(|e| format!("初始化流式客户端失败: {e}"))?;

        Ok(Self {
            short_client,
            chat_client,
            stream_client,
            active_streams: Mutex::new(HashMap::new()),
        })
    }

    pub fn register_stream(&self, request_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut map) = self.active_streams.lock() {
            map.insert(request_id.to_string(), Arc::clone(&flag));
        }
        flag
    }

    pub fn cancel_stream(&self, request_id: &str) -> bool {
        if let Ok(map) = self.active_streams.lock() {
            if let Some(flag) = map.get(request_id) {
                flag.store(true, Ordering::SeqCst);
                return true;
            }
        }
        false
    }

    pub fn unregister_stream(&self, request_id: &str) {
        if let Ok(mut map) = self.active_streams.lock() {
            map.remove(request_id);
        }
    }
}

struct StreamRegistrationGuard<'a> {
    state: &'a AiRuntimeState,
    request_id: String,
}

impl Drop for StreamRegistrationGuard<'_> {
    fn drop(&mut self) {
        self.state.unregister_stream(&self.request_id);
    }
}

pub fn normalize_openai_endpoint(base_url: &str, suffix: &str) -> Result<String, String> {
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

pub fn parse_sse_delta(line: &str) -> Option<String> {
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

#[tauri::command]
pub fn cancel_ai_stream(state: State<'_, AiRuntimeState>, request_id: String) -> bool {
    state.cancel_stream(&request_id)
}

#[tauri::command]
pub async fn ai_list_models(
    state: State<'_, AiRuntimeState>,
    base_url: String,
    api_key: String,
) -> Result<Vec<String>, String> {
    let url = normalize_openai_endpoint(&base_url, "models")?;
    let mut req = state.short_client.get(&url);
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
pub async fn ai_chat_completion(
    state: State<'_, AiRuntimeState>,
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
    let payload = serde_json::json!({
        "model": model.trim(),
        "messages": messages,
        "temperature": temperature.clamp(0.0, 2.0)
    });

    let mut req = state.chat_client.post(&url).json(&payload);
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
#[allow(clippy::too_many_arguments)]
pub async fn ai_chat_completion_stream(
    state: State<'_, AiRuntimeState>,
    base_url: String,
    api_key: String,
    model: String,
    messages: Vec<ChatMessage>,
    temperature: f32,
    request_id: Option<String>,
    on_event: Channel<StreamChunkEvent>,
) -> Result<String, String> {
    if model.trim().is_empty() {
        return Err("请先配置模型名称".to_string());
    }

    let cancel_pair = request_id
        .filter(|id| !id.trim().is_empty())
        .map(|id| {
            let flag = state.register_stream(&id);
            let guard = StreamRegistrationGuard {
                state: state.inner(),
                request_id: id,
            };
            (flag, guard)
        });

    let is_cancelled = || {
        cancel_pair
            .as_ref()
            .is_some_and(|(flag, _)| flag.load(Ordering::SeqCst))
    };

    let url = normalize_openai_endpoint(&base_url, "chat/completions")?;
    let payload = serde_json::json!({
        "model": model.trim(),
        "messages": messages,
        "temperature": temperature.clamp(0.0, 2.0),
        "stream": true
    });

    let mut req = state.stream_client.post(&url).json(&payload);
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("请求模型接口失败 ({url}): {e}"))?;

    if is_cancelled() {
        return Err("已取消流式输出".to_string());
    }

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
        if !is_cancelled() {
            let _ = on_event.send(StreamChunkEvent::Delta(content.clone()));
            let _ = on_event.send(StreamChunkEvent::Done);
        }
        return Ok(content);
    }

    let mut stream = resp.bytes_stream();
    let mut line_buf: Vec<u8> = Vec::new();
    let mut accumulated = String::new();
    let mut saw_sse = false;
    let mut raw_fallback: Vec<u8> = Vec::new();

    while let Some(item) = stream.next().await {
        if is_cancelled() {
            return Err("已取消流式输出".to_string());
        }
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
                if is_cancelled() {
                    return Err("已取消流式输出".to_string());
                }
                accumulated.push_str(&delta);
                let _ = on_event.send(StreamChunkEvent::Delta(delta));
            }
        }
    }

    if !is_cancelled() && !line_buf.is_empty() {
        let line = String::from_utf8_lossy(&line_buf);
        if line.trim_start().starts_with("data:") {
            saw_sse = true;
        }
        if let Some(delta) = parse_sse_delta(&line) {
            accumulated.push_str(&delta);
            let _ = on_event.send(StreamChunkEvent::Delta(delta));
        }
    }

    if !is_cancelled() && !saw_sse && accumulated.is_empty() && !raw_fallback.is_empty() {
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

#[cfg(test)]
mod tests {
    use super::*;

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

    #[test]
    fn stream_cancel_flag_lifecycle() {
        let state = AiRuntimeState::new().unwrap();
        let flag = state.register_stream("req_1");
        assert!(!flag.load(Ordering::SeqCst));
        assert!(state.cancel_stream("req_1"));
        assert!(flag.load(Ordering::SeqCst));
        state.unregister_stream("req_1");
        assert!(!state.cancel_stream("req_1"));
    }
}
