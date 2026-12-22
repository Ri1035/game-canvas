use futures_util::future::{select, Either};
use futures_util::task::AtomicWaker;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::future::Future;
use std::pin::{pin, Pin};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::State;

const MAX_SSE_LINE_BYTES: usize = 2 * 1024 * 1024;
const STREAM_READ_TIMEOUT_SECS: u64 = 60;

/// 可即时唤醒等待中的 Future 的轻量取消信号，确保点击「停止」可立刻打断卡死的网络请求或 SSE 读流。
pub struct CancelSignal {
    cancelled: AtomicBool,
    waker: AtomicWaker,
}

impl CancelSignal {
    pub fn new() -> Self {
        Self {
            cancelled: AtomicBool::new(false),
            waker: AtomicWaker::new(),
        }
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        self.waker.wake();
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::SeqCst)
    }

    pub fn wait(&self) -> CancelFuture<'_> {
        CancelFuture { signal: self }
    }
}

pub struct CancelFuture<'a> {
    signal: &'a CancelSignal,
}

impl Future for CancelFuture<'_> {
    type Output = ();

    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        if self.signal.is_cancelled() {
            return Poll::Ready(());
        }
        self.signal.waker.register(cx.waker());
        if self.signal.is_cancelled() {
            Poll::Ready(())
        } else {
            Poll::Pending
        }
    }
}

async fn race_cancel<F, T>(fut: F, signal: Option<&CancelSignal>) -> Result<T, String>
where
    F: Future<Output = T>,
{
    let Some(sig) = signal else {
        return Ok(fut.await);
    };
    if sig.is_cancelled() {
        return Err("已取消流式输出".to_string());
    }
    let fut = pin!(fut);
    let cancel = pin!(sig.wait());
    match select(fut, cancel).await {
        Either::Left((val, _)) => Ok(val),
        Either::Right(((), _)) => Err("已取消流式输出".to_string()),
    }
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
            model: String::new(),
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

fn is_loopback_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    let rest = lower
        .strip_prefix("http://")
        .or_else(|| lower.strip_prefix("https://"))
        .unwrap_or("");
    let host_port = rest.split(['/', '?', '#']).next().unwrap_or("");
    host_port == "localhost"
        || host_port.starts_with("localhost:")
        || host_port == "127.0.0.1"
        || host_port.starts_with("127.0.0.1:")
        || host_port == "[::1]"
        || host_port.starts_with("[::1]:")
}

pub struct AiRuntimeState {
    short_client: reqwest::Client,
    local_short_client: reqwest::Client,
    chat_client: reqwest::Client,
    local_chat_client: reqwest::Client,
    stream_client: reqwest::Client,
    local_stream_client: reqwest::Client,
    active_streams: Mutex<HashMap<String, Arc<CancelSignal>>>,
}

impl AiRuntimeState {
    pub fn new() -> Result<Self, String> {
        let short_client = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .map_err(|e| format!("初始化模型列表客户端失败: {e}"))?;
        let local_short_client = reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(15))
            .build()
            .map_err(|e| format!("初始化本地模型列表客户端失败: {e}"))?;
        let chat_client = reqwest::Client::builder()
            .timeout(Duration::from_secs(120))
            .build()
            .map_err(|e| format!("初始化对话客户端失败: {e}"))?;
        let local_chat_client = reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(120))
            .build()
            .map_err(|e| format!("初始化本地对话客户端失败: {e}"))?;
        let stream_client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(20))
            .read_timeout(Duration::from_secs(STREAM_READ_TIMEOUT_SECS))
            .build()
            .map_err(|e| format!("初始化流式客户端失败: {e}"))?;
        let local_stream_client = reqwest::Client::builder()
            .no_proxy()
            .connect_timeout(Duration::from_secs(20))
            .read_timeout(Duration::from_secs(STREAM_READ_TIMEOUT_SECS))
            .build()
            .map_err(|e| format!("初始化本地流式客户端失败: {e}"))?;

        Ok(Self {
            short_client,
            local_short_client,
            chat_client,
            local_chat_client,
            stream_client,
            local_stream_client,
            active_streams: Mutex::new(HashMap::new()),
        })
    }

    fn pick_short_client(&self, url: &str) -> &reqwest::Client {
        if is_loopback_url(url) {
            &self.local_short_client
        } else {
            &self.short_client
        }
    }

    fn pick_chat_client(&self, url: &str) -> &reqwest::Client {
        if is_loopback_url(url) {
            &self.local_chat_client
        } else {
            &self.chat_client
        }
    }

    fn pick_stream_client(&self, url: &str) -> &reqwest::Client {
        if is_loopback_url(url) {
            &self.local_stream_client
        } else {
            &self.stream_client
        }
    }

    pub fn register_stream(&self, request_id: &str) -> Arc<CancelSignal> {
        let signal = Arc::new(CancelSignal::new());
        if let Ok(mut map) = self.active_streams.lock() {
            map.insert(request_id.to_string(), Arc::clone(&signal));
        }
        signal
    }

    pub fn cancel_stream(&self, request_id: &str) -> bool {
        if let Ok(map) = self.active_streams.lock() {
            if let Some(signal) = map.get(request_id) {
                signal.cancel();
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

#[allow(clippy::too_many_arguments)]
pub async fn execute_chat_completion_stream<F>(
    state: &AiRuntimeState,
    base_url: &str,
    api_key: &str,
    model: &str,
    messages: &[ChatMessage],
    temperature: f32,
    request_id: Option<String>,
    mut on_event: F,
) -> Result<String, String>
where
    F: FnMut(StreamChunkEvent),
{
    if model.trim().is_empty() {
        return Err("请先配置模型名称".to_string());
    }

    let cancel_pair = request_id
        .filter(|id| !id.trim().is_empty())
        .map(|id| {
            let signal = state.register_stream(&id);
            let guard = StreamRegistrationGuard {
                state,
                request_id: id,
            };
            (signal, guard)
        });

    let cancel_sig = cancel_pair.as_ref().map(|(sig, _)| sig.as_ref());
    let is_cancelled = || cancel_sig.is_some_and(|sig| sig.is_cancelled());

    let url = normalize_openai_endpoint(base_url, "chat/completions")?;
    let payload = serde_json::json!({
        "model": model.trim(),
        "messages": messages,
        "temperature": temperature.clamp(0.0, 2.0),
        "stream": true
    });

    let mut req = state.pick_stream_client(&url).post(&url).json(&payload);
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    let resp = race_cancel(req.send(), cancel_sig)
        .await?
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
        let body = race_cancel(resp.text(), cancel_sig)
            .await?
            .map_err(|e| format!("读取模型响应失败: {e}"))?;
        let parsed: serde_json::Value =
            serde_json::from_str(&body).map_err(|e| format!("解析模型响应 JSON 失败: {e}"))?;
        let content = parsed
            .pointer("/choices/0/message/content")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "响应缺少 choices[0].message.content 字段".to_string())?
            .to_string();
        if !is_cancelled() {
            on_event(StreamChunkEvent::Delta(content.clone()));
            on_event(StreamChunkEvent::Done);
        }
        return Ok(content);
    }

    let mut stream = resp.bytes_stream();
    let mut line_buf: Vec<u8> = Vec::new();
    let mut accumulated = String::new();
    let mut saw_sse = false;
    let mut raw_fallback: Vec<u8> = Vec::new();

    while let Some(item) = race_cancel(stream.next(), cancel_sig).await? {
        if is_cancelled() {
            return Err("已取消流式输出".to_string());
        }
        let chunk = item.map_err(|e| format!("读取流式响应中断: {e}"))?;
        if !saw_sse && raw_fallback.len() < 128 * 1024 {
            raw_fallback.extend_from_slice(&chunk);
        }
        line_buf.extend_from_slice(&chunk);
        if line_buf.len() > MAX_SSE_LINE_BYTES && !line_buf.contains(&b'\n') {
            return Err("流式响应单行超过 2 MiB 上限，已中止读取".to_string());
        }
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
                on_event(StreamChunkEvent::Delta(delta));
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
            on_event(StreamChunkEvent::Delta(delta));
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
                on_event(StreamChunkEvent::Delta(accumulated.clone()));
            }
        }
    }

    on_event(StreamChunkEvent::Done);
    Ok(accumulated)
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
    let mut req = state.pick_short_client(&url).get(&url);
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
        let preview: String = body.chars().take(400).collect();
        return Err(format!("模型服务返回错误 {status}: {preview}"));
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

    let mut req = state.pick_chat_client(&url).post(&url).json(&payload);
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
    execute_chat_completion_stream(
        state.inner(),
        &base_url,
        &api_key,
        &model,
        &messages,
        temperature,
        request_id,
        |ev| {
            let _ = on_event.send(ev);
        },
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    fn read_http_request(stream: &mut std::net::TcpStream) {
        let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
        let mut buf = [0u8; 4096];
        let _ = stream.read(&mut buf);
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
        assert!(is_loopback_url("http://localhost:11434/v1/chat/completions"));
        assert!(is_loopback_url("http://127.0.0.1:1234/v1/models"));
        assert!(!is_loopback_url("https://api.deepseek.com/v1/chat/completions"));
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
        let signal = state.register_stream("req_1");
        assert!(!signal.is_cancelled());
        assert!(state.cancel_stream("req_1"));
        assert!(signal.is_cancelled());
        state.unregister_stream("req_1");
        assert!(!state.cancel_stream("req_1"));
    }

    #[test]
    fn integration_sse_stream_cancel_interrupts_stalled_server() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let (done_tx, done_rx) = std::sync::mpsc::channel::<()>();

        let server = thread::spawn(move || {
            let (mut sock, _) = listener.accept().unwrap();
            read_http_request(&mut sock);
            let headers = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n";
            let _ = sock.write_all(headers.as_bytes());
            let _ = sock.write_all(b"data: {\"choices\":[{\"delta\":{\"content\":\"first\"}}]}\n\n");
            let _ = sock.flush();
            // 模拟上游卡死不发后续帧，直到测试结束或连接关闭
            let _ = done_rx.recv_timeout(Duration::from_secs(5));
        });

        let state = Arc::new(AiRuntimeState::new().unwrap());
        let state_for_cancel = Arc::clone(&state);
        let cancel_thread = thread::spawn(move || {
            thread::sleep(Duration::from_millis(80));
            state_for_cancel.cancel_stream("sse_stall_1");
        });

        let base_url = format!("http://{addr}/v1");
        let msgs = vec![ChatMessage {
            role: "user".to_string(),
            content: "stall test".to_string(),
        }];

        let started = std::time::Instant::now();
        let mut received = Vec::new();
        let res = tauri::async_runtime::block_on(execute_chat_completion_stream(
            &state,
            &base_url,
            "",
            "local-test",
            &msgs,
            0.3,
            Some("sse_stall_1".to_string()),
            |ev| {
                if let StreamChunkEvent::Delta(d) = ev {
                    received.push(d);
                }
            },
        ));
        let elapsed = started.elapsed();

        let _ = done_tx.send(());
        let _ = cancel_thread.join();
        let _ = server.join();

        assert!(res.is_err());
        assert_eq!(received, vec!["first".to_string()]);
        assert!(elapsed < Duration::from_millis(1500), "cancel took too long: {elapsed:?}");
        assert!(!state.cancel_stream("sse_stall_1"));
    }

    #[test]
    fn integration_sse_stream_parses_split_utf8_cjk_and_done() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();

        let server = thread::spawn(move || {
            let (mut sock, _) = listener.accept().unwrap();
            read_http_request(&mut sock);
            let headers = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nConnection: close\r\n\r\n";
            sock.write_all(headers.as_bytes()).unwrap();

            // Split a multi-byte UTF-8 Chinese payload mid-character across TCP writes
            let line1 = "data: {\"choices\":[{\"delta\":{\"content\":\"战斗系统\"}}]}\n\n".as_bytes();
            let split_at = line1.len() - 10;
            sock.write_all(&line1[..split_at]).unwrap();
            sock.flush().unwrap();
            thread::sleep(Duration::from_millis(15));
            sock.write_all(&line1[split_at..]).unwrap();
            sock.write_all(b": keep-alive\n").unwrap();
            sock.write_all("data: {\"choices\":[{\"delta\":{\"content\":\"已联调\"}}]}\n\n".as_bytes())
                .unwrap();
            sock.write_all(b"data: [DONE]\n\n").unwrap();
            sock.flush().unwrap();
        });

        let state = AiRuntimeState::new().unwrap();
        let base_url = format!("http://{addr}/v1");
        let msgs = vec![ChatMessage {
            role: "user".to_string(),
            content: "hello".to_string(),
        }];

        let mut chunks: Vec<String> = Vec::new();
        let mut saw_done = false;
        let full = tauri::async_runtime::block_on(execute_chat_completion_stream(
            &state,
            &base_url,
            "",
            "local-test",
            &msgs,
            0.3,
            Some("sse_ok_1".to_string()),
            |ev| match ev {
                StreamChunkEvent::Delta(d) => chunks.push(d),
                StreamChunkEvent::Done => saw_done = true,
            },
        ))
        .unwrap();

        server.join().unwrap();
        assert_eq!(full, "战斗系统已联调");
        assert_eq!(chunks, vec!["战斗系统".to_string(), "已联调".to_string()]);
        assert!(saw_done);
        assert!(!state.cancel_stream("sse_ok_1"));
    }

    #[test]
    fn integration_sse_stream_respects_cancel_and_cleans_slot() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();

        let server = thread::spawn(move || {
            let (mut sock, _) = listener.accept().unwrap();
            read_http_request(&mut sock);
            let headers = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n";
            let _ = sock.write_all(headers.as_bytes());
            for i in 1..=6 {
                let frame = format!("data: {{\"choices\":[{{\"delta\":{{\"content\":\"段{i}\"}}}}]}}\n\n");
                if sock.write_all(frame.as_bytes()).is_err() {
                    break;
                }
                let _ = sock.flush();
                thread::sleep(Duration::from_millis(25));
            }
        });

        let state = AiRuntimeState::new().unwrap();
        let base_url = format!("http://{addr}/v1");
        let msgs = vec![ChatMessage {
            role: "user".to_string(),
            content: "cancel test".to_string(),
        }];

        let mut received = Vec::new();
        let res = tauri::async_runtime::block_on(execute_chat_completion_stream(
            &state,
            &base_url,
            "",
            "local-test",
            &msgs,
            0.3,
            Some("sse_cancel_1".to_string()),
            |ev| {
                if let StreamChunkEvent::Delta(d) = ev {
                    received.push(d);
                    state.cancel_stream("sse_cancel_1");
                }
            },
        ));

        let _ = server.join();
        assert!(res.is_err());
        assert_eq!(received, vec!["段1".to_string()]);
        assert!(!state.cancel_stream("sse_cancel_1"));
    }

    #[test]
    fn integration_non_sse_json_fallback_returns_content() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();

        let server = thread::spawn(move || {
            let (mut sock, _) = listener.accept().unwrap();
            read_http_request(&mut sock);
            let body = r#"{"choices":[{"message":{"content":"普通JSON回退成功"}}]}"#;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            sock.write_all(resp.as_bytes()).unwrap();
            sock.flush().unwrap();
        });

        let state = AiRuntimeState::new().unwrap();
        let base_url = format!("http://{addr}/v1");
        let msgs = vec![ChatMessage {
            role: "user".to_string(),
            content: "json fallback".to_string(),
        }];

        let mut deltas = Vec::new();
        let full = tauri::async_runtime::block_on(execute_chat_completion_stream(
            &state,
            &base_url,
            "",
            "local-test",
            &msgs,
            0.3,
            None,
            |ev| {
                if let StreamChunkEvent::Delta(d) = ev {
                    deltas.push(d);
                }
            },
        ))
        .unwrap();

        server.join().unwrap();
        assert_eq!(full, "普通JSON回退成功");
        assert_eq!(deltas, vec!["普通JSON回退成功".to_string()]);
    }
}
