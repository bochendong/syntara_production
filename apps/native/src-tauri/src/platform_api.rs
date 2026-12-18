use std::time::Duration;

use futures_util::StreamExt;
use reqwest::{Client, Method, Response, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};

const DEV_API_BASE_URL: &str = "http://127.0.0.1:3000";
const COMPILED_API_BASE_URL: Option<&str> = option_env!("SYNTARA_NATIVE_API_BASE_URL");
const PLATFORM_STREAM_EVENT: &str = "syntara://platform-ai-stream";
const LEGACY_AI_STREAM_EVENT: &str = "syntara://ai-stream";
pub(crate) const DEFAULT_TIMEOUT: Duration = Duration::from_secs(180);
const LONG_RUNNING_TIMEOUT: Duration = Duration::from_secs(900);
const MAX_JSON_RESPONSE_BYTES: usize = 96 * 1024 * 1024;
#[allow(dead_code)] // Used by the asset installer once signed lecture URLs are persisted.
const MAX_DOWNLOAD_BYTES: usize = 256 * 1024 * 1024;

const CAPABILITIES_PATH: &str = "/api/native/v1/capabilities";
/// 手机 / 桌面端独立的 Agent 聊天（SSE）。
const CHAT_PATH: &str = "/api/native/v2/chat";
const MINI_LECTURES_PATH: &str = "/api/native/v1/mini-lectures";
const GRADE_PATH: &str = "/api/native/v1/grade";
const CODE_GRADE_PATH: &str = "/api/native/v1/problem-code";
const TRANSCRIPTIONS_PATH: &str = "/api/native/v1/transcriptions";
const REALTIME_TRANSCRIPTION_PATH: &str = "/api/native/v1/realtime-transcription";
const SYLLABUS_PARSE_PATH: &str = "/api/native/v1/syllabus/parse";
const AUTH_DEVICE_START_PATH: &str = "/api/native/v1/auth/device/start";
const AUTH_DEVICE_TOKEN_PATH: &str = "/api/native/v1/auth/device/token";
const AUTH_REFRESH_PATH: &str = "/api/native/v1/auth/refresh";
const AUTH_ME_PATH: &str = "/api/native/v1/auth/me";
const AUTH_LOGOUT_PATH: &str = "/api/native/v1/auth/logout";
const COURSES_PATH: &str = "/api/native/v1/courses";
const CONVERSATIONS_PATH: &str = "/api/native/v1/conversations";
const USAGE_PATH: &str = "/api/native/v1/usage";
const COURSE_DATA_PATH: &str = "/api/native/v1/course-data";
const NOTEBOOKS_PATH: &str = "/api/native/v1/notebooks";
const LEARNING_PROGRESS_PATH: &str = "/api/native/v1/learning-progress";
const WORKSPACE_FILES_PATH: &str = "/api/native/v1/workspace-files";
/// App 自己写的学习记忆（网页不可见），三端同步。
const MEMORIES_PATH: &str = "/api/native/v1/memories";
const PROBLEMS_PATH: &str = "/api/native/v1/problems";
/// 商城（机构课程）和加入后的「有更新」。
const STORE_PATH: &str = "/api/native/v1/store";
/// 老师上课：输课堂码 / 班级码，看老师发的题。手机端不用。
const CLASSROOM_PATH: &str = "/api/native/v1/classroom";
/// 老师的「教学」页：班级、名单、上课大屏。
const TEACH_PATH: &str = "/api/native/v1/teach";
/// 管理员的「管理」页：全站模型、API Key、账号身份、用量额度。
const ADMIN_PATH: &str = "/api/native/v1/admin";
/// 资料页上传的笔记 / 题目。
const MATERIALS_PATH: &str = "/api/native/v1/materials";
const ONBOARDING_PATH: &str = "/api/native/v1/onboarding";

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformAuthRequest {
    #[serde(default)]
    pub(crate) syntara_token: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformQueryRequest {
    #[serde(default)]
    pub(crate) syntara_token: Option<String>,
    #[serde(default)]
    pub(crate) query: std::collections::BTreeMap<String, String>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformJsonRequest {
    pub(crate) request_id: String,
    pub(crate) payload: Value,
    #[serde(default)]
    pub(crate) syntara_token: Option<String>,
    #[serde(default)]
    pub(crate) idempotency_key: Option<String>,
    #[serde(default)]
    pub(crate) model: Option<String>,
    /// 回复强度（low / medium / high），由平台按网页端同一套档位选模型。
    #[serde(default)]
    pub(crate) response_strength: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformConfiguration {
    pub configured: bool,
    pub api_base_url: Option<String>,
    pub source: Option<&'static str>,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformStreamEvent {
    request_id: String,
    sequence: u64,
    event_id: Option<String>,
    event: String,
    data: Value,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformChatResult {
    pub request_id: String,
    pub text: String,
    pub model: Option<String>,
    pub response_id: Option<String>,
    pub input_tokens: Option<u64>,
    pub output_tokens: Option<u64>,
    pub final_event: Value,
}

#[derive(Default)]
struct SseParser {
    buffer: Vec<u8>,
}

#[derive(Debug)]
struct SseFrame {
    event: Option<String>,
    id: Option<String>,
    data: String,
}

impl SseParser {
    fn push(&mut self, chunk: &[u8]) -> Result<Vec<String>, String> {
        self.buffer.extend_from_slice(chunk);
        self.take_complete_blocks()
    }

    fn finish(&mut self) -> Result<Vec<String>, String> {
        let mut blocks = self.take_complete_blocks()?;
        if !self.buffer.iter().all(u8::is_ascii_whitespace) {
            blocks.push(
                String::from_utf8(std::mem::take(&mut self.buffer))
                    .map_err(|_| "平台返回了无效的 UTF-8 事件流。".to_string())?,
            );
        }
        Ok(blocks)
    }

    fn take_complete_blocks(&mut self) -> Result<Vec<String>, String> {
        let mut blocks = Vec::new();
        loop {
            let lf = self
                .buffer
                .windows(2)
                .position(|window| window == b"\n\n")
                .map(|index| (index, 2));
            let crlf = self
                .buffer
                .windows(4)
                .position(|window| window == b"\r\n\r\n")
                .map(|index| (index, 4));
            let boundary = match (lf, crlf) {
                (Some(left), Some(right)) => Some(if left.0 <= right.0 { left } else { right }),
                (Some(found), None) | (None, Some(found)) => Some(found),
                (None, None) => None,
            };
            let Some((index, separator_length)) = boundary else {
                break;
            };
            let block = self.buffer.drain(..index).collect::<Vec<_>>();
            self.buffer.drain(..separator_length);
            if !block.iter().all(u8::is_ascii_whitespace) {
                blocks.push(
                    String::from_utf8(block)
                        .map_err(|_| "平台返回了无效的 UTF-8 事件流。".to_string())?,
                );
            }
        }
        Ok(blocks)
    }
}

fn parse_sse_frame(block: &str) -> Option<SseFrame> {
    let mut event = None;
    let mut id = None;
    let mut data = Vec::new();
    for raw_line in block.lines() {
        let line = raw_line.trim_end_matches('\r');
        if line.starts_with(':') {
            continue;
        }
        let (field, value) = line
            .split_once(':')
            .map(|(field, value)| (field, value.strip_prefix(' ').unwrap_or(value)))
            .unwrap_or((line, ""));
        match field {
            "event" => event = Some(value.to_string()),
            "id" => id = Some(value.to_string()),
            "data" => data.push(value.to_string()),
            _ => {}
        }
    }
    (!data.is_empty()).then(|| SseFrame {
        event,
        id,
        data: data.join("\n"),
    })
}

fn normalized_sensitive_key(key: &str) -> String {
    key.chars()
        .filter(|character| character.is_ascii_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn is_forbidden_provider_field(key: &str) -> bool {
    let key = normalized_sensitive_key(key);
    key == "authorization"
        || key == "providerkey"
        || key == "providercredential"
        || key == "providercredentials"
        || key.ends_with("apikey")
        || key == "baseurl"
        || key.ends_with("baseurl")
}

fn reject_provider_credentials_at(value: &Value, path: &str) -> Result<(), String> {
    match value {
        Value::Object(object) => {
            for (key, child) in object {
                let child_path = if path.is_empty() {
                    key.to_string()
                } else {
                    format!("{path}.{key}")
                };
                if is_forbidden_provider_field(key) {
                    return Err(format!(
                        "原生请求不能包含供应商密钥或 Base URL 字段：{child_path}"
                    ));
                }
                reject_provider_credentials_at(child, &child_path)?;
            }
        }
        Value::Array(items) => {
            for (index, child) in items.iter().enumerate() {
                reject_provider_credentials_at(child, &format!("{path}[{index}]"))?;
            }
        }
        _ => {}
    }
    Ok(())
}

pub fn reject_provider_credentials(value: &Value) -> Result<(), String> {
    reject_provider_credentials_at(value, "")
}

fn is_loopback_host(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "::1")
}

fn validate_api_base_url(raw: &str) -> Result<Url, String> {
    let mut url = Url::parse(raw.trim())
        .map_err(|error| format!("SYNTARA_NATIVE_API_BASE_URL 无效：{error}"))?;
    if !url.username().is_empty() || url.password().is_some() {
        return Err("平台 API 地址不能包含用户名或密码。".to_string());
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err("平台 API 地址不能包含 query 或 fragment。".to_string());
    }
    if url.path() != "/" && !url.path().is_empty() {
        return Err("平台 API 地址只能配置 origin，不能包含路径。".to_string());
    }
    let host = url
        .host_str()
        .ok_or_else(|| "平台 API 地址缺少 host。".to_string())?;
    if cfg!(debug_assertions) {
        if url.scheme() != "https" && !(url.scheme() == "http" && is_loopback_host(host)) {
            return Err("开发模式只允许 HTTPS，或 loopback HTTP 平台地址。".to_string());
        }
    } else if url.scheme() != "https" {
        return Err("正式安装包的平台 API 地址必须使用 HTTPS。".to_string());
    }
    url.set_path("/");
    Ok(url)
}

fn configured_base_url() -> Result<(Url, &'static str), String> {
    if let Ok(runtime) = std::env::var("SYNTARA_NATIVE_API_BASE_URL") {
        if !runtime.trim().is_empty() {
            return validate_api_base_url(&runtime).map(|url| (url, "runtime-env"));
        }
    }
    if let Some(compiled) = COMPILED_API_BASE_URL.filter(|value| !value.trim().is_empty()) {
        return validate_api_base_url(compiled).map(|url| (url, "compiled-origin"));
    }
    if cfg!(debug_assertions) {
        return validate_api_base_url(DEV_API_BASE_URL).map(|url| (url, "development-default"));
    }
    Err(
        "正式安装包尚未配置平台 API。请在构建时设置 HTTPS 的 SYNTARA_NATIVE_API_BASE_URL。"
            .to_string(),
    )
}

pub fn platform_configuration() -> PlatformConfiguration {
    match configured_base_url() {
        Ok((url, source)) => PlatformConfiguration {
            configured: true,
            api_base_url: Some(url.as_str().trim_end_matches('/').to_string()),
            source: Some(source),
            error: None,
        },
        Err(error) => PlatformConfiguration {
            configured: false,
            api_base_url: None,
            source: None,
            error: Some(error),
        },
    }
}

fn endpoint_url(path: &str) -> Result<Url, String> {
    let (base, _) = configured_base_url()?;
    base.join(path.trim_start_matches('/'))
        .map_err(|error| format!("无法构造平台 API 地址：{error}"))
}

fn http_client(timeout: Duration) -> Result<Client, String> {
    Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(timeout)
        .user_agent(concat!("Syntara Native/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|error| format!("无法创建平台连接：{error}"))
}

#[tauri::command]
pub async fn native_local_test_login() -> Result<Option<Value>, String> {
    if !cfg!(debug_assertions) {
        return Ok(None);
    }
    let (base, _) = configured_base_url()?;
    if !base.host_str().is_some_and(is_loopback_host) {
        return Ok(None);
    }
    let response = http_client(Duration::from_secs(30))?
        .post(
            base.join("api/native/v1/auth/local-test")
                .map_err(|e| e.to_string())?,
        )
        .json(&json!({}))
        .send()
        .await
        .map_err(|error| format!("无法连接本地测试服务：{error}"))?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    let payload = response_json(response).await?;
    Ok(Some(payload.get("data").cloned().unwrap_or(payload)))
}

fn apply_platform_headers(
    mut builder: reqwest::RequestBuilder,
    syntara_token: Option<&str>,
    request_id: Option<&str>,
    idempotency_key: Option<&str>,
    model: Option<&str>,
) -> reqwest::RequestBuilder {
    if let Some(token) = syntara_token
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        builder = builder.bearer_auth(token);
    }
    if let Some(request_id) = request_id.map(str::trim).filter(|value| !value.is_empty()) {
        builder = builder.header("X-Request-Id", request_id);
    }
    if let Some(idempotency_key) = idempotency_key
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        builder = builder.header("Idempotency-Key", idempotency_key);
    }
    if let Some(model) = model.map(str::trim).filter(|value| !value.is_empty()) {
        builder = builder.header("X-Model", model);
    }
    builder.header("X-Syntara-Native-Version", env!("CARGO_PKG_VERSION"))
}

fn platform_error_message(status: reqwest::StatusCode, payload: &Value) -> String {
    if status == reqwest::StatusCode::UNAUTHORIZED {
        return "尚未配置 Syntara 平台登录凭据，请先完成 App 登录后重试（HTTP 401）。".to_string();
    }
    let message = payload
        .pointer("/error/message")
        .or_else(|| payload.pointer("/data/error/message"))
        .or_else(|| payload.pointer("/message"))
        .or_else(|| payload.pointer("/error"))
        .and_then(Value::as_str)
        .unwrap_or("平台请求失败。");
    format!("{message}（HTTP {status}）")
}

async fn response_json(response: Response) -> Result<Value, String> {
    let status = response.status();
    if response
        .content_length()
        .is_some_and(|length| length as usize > MAX_JSON_RESPONSE_BYTES)
    {
        return Err("平台响应超过 96 MB 安全限制。".to_string());
    }
    let mut bytes = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| format!("无法读取平台响应：{error}"))?;
        if bytes.len().saturating_add(chunk.len()) > MAX_JSON_RESPONSE_BYTES {
            return Err("平台响应超过 96 MB 安全限制。".to_string());
        }
        bytes.extend_from_slice(&chunk);
    }
    let payload = serde_json::from_slice::<Value>(&bytes).map_err(|_| {
        if status == reqwest::StatusCode::NOT_FOUND {
            return "当前版本的登录服务尚未上线，请稍后重试（HTTP 404）。".to_string();
        }
        if !status.is_success() {
            return format!("平台服务暂时不可用，请稍后重试（HTTP {status}）。");
        }
        "平台返回了无法解析的响应，请稍后重试。".to_string()
    })?;
    if !status.is_success() {
        return Err(platform_error_message(status, &payload));
    }
    if payload.get("ok").and_then(Value::as_bool) == Some(false)
        || payload.get("success").and_then(Value::as_bool) == Some(false)
    {
        return Err(platform_error_message(status, &payload));
    }
    Ok(payload)
}

async fn request_json(
    method: Method,
    path: &str,
    payload: Option<&Value>,
    syntara_token: Option<&str>,
    request_id: Option<&str>,
    idempotency_key: Option<&str>,
    model: Option<&str>,
    timeout: Duration,
) -> Result<Value, String> {
    if let Some(payload) = payload {
        reject_provider_credentials(payload)?;
    }
    let client = http_client(timeout)?;
    let url = endpoint_url(path)?;
    let builder = apply_platform_headers(
        client.request(method, url),
        syntara_token,
        request_id,
        idempotency_key,
        model,
    );
    let builder = if let Some(payload) = payload {
        builder.json(payload)
    } else {
        builder
    };
    let response = builder
        .send()
        .await
        .map_err(|error| format!("无法连接 Syntara 平台服务：{error}"))?;
    response_json(response).await
}

pub async fn get_json(path: &str, syntara_token: Option<&str>) -> Result<Value, String> {
    request_json(
        Method::GET,
        path,
        None,
        syntara_token,
        None,
        None,
        None,
        DEFAULT_TIMEOUT,
    )
    .await
}

fn path_with_query(path: &str, query: &std::collections::BTreeMap<String, String>) -> String {
    if query.is_empty() {
        return path.to_string();
    }
    let mut url = Url::parse("http://localhost/").expect("static URL is valid");
    url.query_pairs_mut().extend_pairs(query.iter());
    format!("{path}?{}", url.query().unwrap_or_default())
}

pub async fn post_json(
    path: &str,
    request: &PlatformJsonRequest,
    timeout: Duration,
) -> Result<Value, String> {
    request_json(
        Method::POST,
        path,
        Some(&request.payload),
        request.syntara_token.as_deref(),
        Some(&request.request_id),
        request.idempotency_key.as_deref(),
        request.model.as_deref(),
        timeout,
    )
    .await
}

fn envelope_data(payload: &Value) -> &Value {
    if payload.get("ok").and_then(Value::as_bool) == Some(true)
        || payload.get("success").and_then(Value::as_bool) == Some(true)
    {
        payload.get("data").unwrap_or(payload)
    } else {
        payload
    }
}

fn value_at_paths<'a>(payload: &'a Value, paths: &[&str]) -> Option<&'a Value> {
    paths.iter().find_map(|path| payload.pointer(path))
}

fn string_at_paths(payload: &Value, paths: &[&str]) -> Option<String> {
    value_at_paths(payload, paths)
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
}

fn u64_at_paths(payload: &Value, paths: &[&str]) -> Option<u64> {
    value_at_paths(payload, paths).and_then(Value::as_u64)
}

fn stream_event_name(frame: &SseFrame, payload: &Value) -> String {
    payload
        .get("type")
        .or_else(|| payload.get("event"))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
        .or_else(|| frame.event.clone())
        .unwrap_or_else(|| "message".to_string())
}

fn stream_delta(payload: &Value) -> Option<String> {
    string_at_paths(
        payload,
        &[
            "/delta",
            "/content",
            "/data/delta",
            "/data/content",
            "/data/textDelta",
        ],
    )
}

fn response_text(payload: &Value) -> Option<String> {
    let payload = envelope_data(payload);
    string_at_paths(
        payload,
        &[
            "/text",
            "/replyText",
            "/assistantMessage/text",
            "/answer/text",
            "/result/text",
            "/message/text",
        ],
    )
}

fn response_error(payload: &Value) -> Option<String> {
    string_at_paths(
        payload,
        &[
            "/error/message",
            "/data/error/message",
            "/message",
            "/error",
        ],
    )
}

fn emit_platform_stream(app: &AppHandle, event: &PlatformStreamEvent) {
    let _ = app.emit(PLATFORM_STREAM_EVENT, event);
}

fn emit_legacy_stream(
    app: &AppHandle,
    request_id: &str,
    kind: &str,
    delta: Option<String>,
    message: Option<String>,
) {
    let _ = app.emit(
        LEGACY_AI_STREAM_EVENT,
        json!({
            "requestId": request_id,
            "kind": kind,
            "delta": delta,
            "message": message,
        }),
    );
}

fn collect_stream_frame(
    app: &AppHandle,
    request_id: &str,
    sequence: &mut u64,
    frame: SseFrame,
    output: &mut String,
    final_event: &mut Value,
) -> Result<(), String> {
    if frame.data == "[DONE]" {
        return Ok(());
    }
    let event_id = frame.id.clone();
    let payload = serde_json::from_str::<Value>(&frame.data).unwrap_or_else(|_| {
        json!({
            "type": frame.event.clone().unwrap_or_else(|| "message".to_string()),
            "data": frame.data,
        })
    });
    let event_name = stream_event_name(&frame, &payload);
    *sequence += 1;
    let platform_event = PlatformStreamEvent {
        request_id: request_id.to_string(),
        sequence: *sequence,
        event_id,
        event: event_name.clone(),
        data: payload.clone(),
    };
    emit_platform_stream(app, &platform_event);

    if matches!(event_name.as_str(), "text_delta" | "delta") {
        if let Some(delta) = stream_delta(&payload) {
            output.push_str(&delta);
            emit_legacy_stream(app, request_id, "delta", Some(delta), None);
        }
    } else if event_name == "done" {
        if let Some(text) = response_text(&payload) {
            if output.is_empty() {
                output.push_str(&text);
            }
        }
        *final_event = payload;
        emit_legacy_stream(app, request_id, "done", None, None);
    } else if event_name == "error" {
        let message = response_error(&payload).unwrap_or_else(|| "平台生成失败。".to_string());
        emit_legacy_stream(app, request_id, "error", None, Some(message.clone()));
        return Err(message);
    }
    Ok(())
}

fn chat_result_from_payload(
    request_id: &str,
    payload: Value,
) -> Result<PlatformChatResult, String> {
    let data = envelope_data(&payload);
    let text = response_text(data).unwrap_or_default();
    if text.trim().is_empty() {
        return Err("平台没有返回 Agent 回复。".to_string());
    }
    Ok(PlatformChatResult {
        request_id: request_id.to_string(),
        text,
        model: string_at_paths(
            data,
            &[
                "/model",
                "/model/id",
                "/metadata/model/model",
                "/assistantMessage/metadata/model/model",
            ],
        ),
        response_id: string_at_paths(
            data,
            &[
                "/responseId",
                "/metadata/model/responseId",
                "/assistantMessage/metadata/model/responseId",
                "/id",
            ],
        ),
        input_tokens: u64_at_paths(
            data,
            &[
                "/inputTokens",
                "/usage/inputTokens",
                "/metadata/model/inputTokens",
                "/assistantMessage/metadata/model/inputTokens",
            ],
        ),
        output_tokens: u64_at_paths(
            data,
            &[
                "/outputTokens",
                "/usage/outputTokens",
                "/metadata/model/outputTokens",
                "/assistantMessage/metadata/model/outputTokens",
            ],
        ),
        final_event: payload,
    })
}

async fn execute_streaming_turn(
    app: AppHandle,
    request: PlatformJsonRequest,
    path: &str,
) -> Result<PlatformChatResult, String> {
    reject_provider_credentials(&request.payload)?;
    let client = http_client(DEFAULT_TIMEOUT)?;
    let url = endpoint_url(path)?;
    let mut builder = apply_platform_headers(
        client.post(url),
        request.syntara_token.as_deref(),
        Some(&request.request_id),
        request.idempotency_key.as_deref(),
        request.model.as_deref(),
    );
    if let Some(strength) = request
        .response_strength
        .as_deref()
        .map(str::trim)
        .filter(|value| matches!(*value, "low" | "medium" | "high"))
    {
        builder = builder.header("X-Response-Strength", strength);
    }
    let response = builder
        .header("Accept", "text/event-stream, application/json")
        .json(&request.payload)
        .send()
        .await
        .map_err(|error| format!("无法连接 Syntara 教学服务：{error}"))?;

    if !response.status().is_success() {
        return response_json(response)
            .await
            .and_then(|_| Err("平台教学请求失败，但服务没有返回错误详情。".to_string()));
    }
    let is_sse = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.to_ascii_lowercase().contains("text/event-stream"));
    if !is_sse {
        let payload = response_json(response).await?;
        let result = chat_result_from_payload(&request.request_id, payload.clone())?;
        emit_platform_stream(
            &app,
            &PlatformStreamEvent {
                request_id: request.request_id.clone(),
                sequence: 1,
                event_id: None,
                event: "done".to_string(),
                data: payload,
            },
        );
        emit_legacy_stream(&app, &request.request_id, "done", None, None);
        return Ok(result);
    }

    let mut stream = response.bytes_stream();
    let mut parser = SseParser::default();
    let mut output = String::new();
    let mut sequence = 0;
    let mut final_event = Value::Null;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| format!("平台回复中断：{error}"))?;
        for block in parser.push(&chunk)? {
            if let Some(frame) = parse_sse_frame(&block) {
                collect_stream_frame(
                    &app,
                    &request.request_id,
                    &mut sequence,
                    frame,
                    &mut output,
                    &mut final_event,
                )?;
            }
        }
    }
    for block in parser.finish()? {
        if let Some(frame) = parse_sse_frame(&block) {
            collect_stream_frame(
                &app,
                &request.request_id,
                &mut sequence,
                frame,
                &mut output,
                &mut final_event,
            )?;
        }
    }
    if output.trim().is_empty() {
        if let Some(text) = response_text(&final_event) {
            output = text;
        }
    }
    if output.trim().is_empty() {
        return Err("平台没有返回 Agent 回复。".to_string());
    }
    let metadata = envelope_data(&final_event);
    Ok(PlatformChatResult {
        request_id: request.request_id,
        text: output.trim().to_string(),
        model: string_at_paths(
            metadata,
            &[
                "/model",
                "/metadata/model/model",
                "/assistantMessage/metadata/model/model",
            ],
        ),
        response_id: string_at_paths(
            metadata,
            &[
                "/responseId",
                "/metadata/model/responseId",
                "/assistantMessage/metadata/model/responseId",
            ],
        ),
        input_tokens: u64_at_paths(
            metadata,
            &[
                "/inputTokens",
                "/usage/inputTokens",
                "/metadata/model/inputTokens",
                "/assistantMessage/metadata/model/inputTokens",
            ],
        ),
        output_tokens: u64_at_paths(
            metadata,
            &[
                "/outputTokens",
                "/usage/outputTokens",
                "/metadata/model/outputTokens",
                "/assistantMessage/metadata/model/outputTokens",
            ],
        ),
        final_event,
    })
}

#[allow(dead_code)] // Foundation for signed lecture-asset downloads; persistence is a separate slice.
pub async fn download_asset(url: &str) -> Result<Vec<u8>, String> {
    let parsed = Url::parse(url).map_err(|error| format!("资源下载地址无效：{error}"))?;
    let host = parsed
        .host_str()
        .ok_or_else(|| "资源下载地址缺少 host。".to_string())?;
    if parsed.scheme() != "https"
        && !(cfg!(debug_assertions) && parsed.scheme() == "http" && is_loopback_host(host))
    {
        return Err("资源下载必须使用 HTTPS；开发模式仅允许 loopback HTTP。".to_string());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("资源下载地址不能包含用户名或密码。".to_string());
    }
    let response = http_client(LONG_RUNNING_TIMEOUT)?
        .get(parsed)
        .send()
        .await
        .map_err(|error| format!("资源下载失败：{error}"))?;
    if !response.status().is_success() {
        return Err(format!("资源下载失败（HTTP {}）。", response.status()));
    }
    if response
        .content_length()
        .is_some_and(|length| length as usize > MAX_DOWNLOAD_BYTES)
    {
        return Err("资源超过 256 MB 限制。".to_string());
    }
    let mut bytes = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| format!("资源下载中断：{error}"))?;
        if bytes.len().saturating_add(chunk.len()) > MAX_DOWNLOAD_BYTES {
            return Err("资源超过 256 MB 限制。".to_string());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

#[tauri::command]
pub async fn native_get_capabilities(request: PlatformAuthRequest) -> Result<Value, String> {
    get_json(CAPABILITIES_PATH, request.syntara_token.as_deref()).await
}

#[tauri::command]
pub async fn native_tester_login_config() -> Result<Value, String> {
    get_json("api/auth/tester", None).await
}

#[tauri::command]
pub async fn native_tester_login(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json("api/native/v1/auth/tester", &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_start_device_auth(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(AUTH_DEVICE_START_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_poll_device_auth(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(AUTH_DEVICE_TOKEN_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_refresh_device_auth(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(AUTH_REFRESH_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_current_user(request: PlatformAuthRequest) -> Result<Value, String> {
    get_json(AUTH_ME_PATH, request.syntara_token.as_deref()).await
}

#[tauri::command]
pub async fn native_logout_device(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(AUTH_LOGOUT_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_chat(
    app: AppHandle,
    request: PlatformJsonRequest,
) -> Result<PlatformChatResult, String> {
    execute_streaming_turn(app, request, CHAT_PATH).await
}

#[tauri::command]
pub async fn native_create_mini_lecture(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(MINI_LECTURES_PATH, &request, LONG_RUNNING_TIMEOUT).await
}

#[tauri::command]
pub async fn native_grade_answer(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(GRADE_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_transcribe_audio(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(TRANSCRIPTIONS_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_start_realtime_transcription(
    request: PlatformJsonRequest,
) -> Result<Value, String> {
    post_json(REALTIME_TRANSCRIPTION_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_parse_syllabus(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(SYLLABUS_PARSE_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_list_platform_courses(request: PlatformAuthRequest) -> Result<Value, String> {
    get_json(COURSES_PATH, request.syntara_token.as_deref()).await
}

#[tauri::command]
pub async fn native_get_weekly_usage(request: PlatformAuthRequest) -> Result<Value, String> {
    get_json(USAGE_PATH, request.syntara_token.as_deref()).await
}

#[tauri::command]
pub async fn native_get_conversations(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(CONVERSATIONS_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_get_course_data(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(COURSE_DATA_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_get_notebook(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(NOTEBOOKS_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_get_mini_lecture(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(MINI_LECTURES_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_save_learning_progress(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(LEARNING_PROGRESS_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_workspace_files(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(WORKSPACE_FILES_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_sync_workspace_file(request: PlatformJsonRequest) -> Result<Value, String> {
    let action = request.payload.get("action").and_then(Value::as_str);
    let timeout = if action == Some("importProblemPdf")
        || (action == Some("chatVideo")
            && request.payload.get("mode").and_then(Value::as_str) != Some("quick"))
    {
        Duration::from_secs(365)
    } else {
        DEFAULT_TIMEOUT
    };
    post_json(WORKSPACE_FILES_PATH, &request, timeout).await
}

#[tauri::command]
pub async fn native_get_memories(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(MEMORIES_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_sync_memories(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(MEMORIES_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_grade_code(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(CODE_GRADE_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_hidden_tests(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json("api/native/v1/hidden-tests", &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_problems(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(PROBLEMS_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_upload_problem_attempts(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(PROBLEMS_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_store(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(STORE_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_store_action(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(STORE_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_classroom(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(CLASSROOM_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_classroom_action(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(CLASSROOM_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_teach(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(TEACH_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_teach_action(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(TEACH_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_admin(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(ADMIN_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_admin_action(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(ADMIN_PATH, &request, DEFAULT_TIMEOUT).await
}

/// 固定管理员导出接口；流式保存到下载目录，不接收任意 URL 或磁盘路径。
#[tauri::command]
pub async fn native_download_admin_course(
    app: AppHandle,
    request: PlatformQueryRequest,
) -> Result<Value, String> {
    use std::io::Write;
    let course_id = request
        .query
        .get("courseId")
        .filter(|id| {
            !id.is_empty()
                && id.len() <= 200
                && id
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
        })
        .ok_or("课程 ID 无效。")?;
    let mut query = std::collections::BTreeMap::new();
    query.insert("export".to_string(), "1".to_string());
    query.insert("courseId".to_string(), course_id.clone());
    let response = apply_platform_headers(
        http_client(LONG_RUNNING_TIMEOUT)?.get(endpoint_url(&path_with_query(ADMIN_PATH, &query))?),
        request.syntara_token.as_deref(),
        None,
        None,
        None,
    )
    .send()
    .await
    .map_err(|error| format!("无法下载课程资料：{error}"))?;
    if !response.status().is_success() {
        response_json(response).await?;
        return Err("无法下载课程资料。".to_string());
    }
    if !response
        .headers()
        .get("Content-Type")
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.starts_with("application/zip"))
    {
        return Err("课程资料没有返回有效的 ZIP 文件。".to_string());
    }
    let directory = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos();
    let destination = directory.join(format!("course-{course_id}-materials-{stamp}.zip"));
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&destination)
        .map_err(|error| error.to_string())?;
    let result: Result<(), String> = async {
        let mut stream = response.bytes_stream();
        let mut total = 0usize;
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|error| format!("资料下载中断：{error}"))?;
            total = total.saturating_add(chunk.len());
            if total > MAX_DOWNLOAD_BYTES {
                return Err("资料包超过 256 MB 下载限制。".to_string());
            }
            file.write_all(&chunk).map_err(|error| error.to_string())?;
        }
        if total == 0 {
            return Err("课程资料包为空。".to_string());
        }
        file.flush().map_err(|error| error.to_string())
    }
    .await;
    drop(file);
    if let Err(error) = result {
        let _ = std::fs::remove_file(&destination);
        return Err(error);
    }
    Ok(json!({ "path": destination.to_string_lossy() }))
}

#[tauri::command]
pub async fn native_upload_material(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(MATERIALS_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_onboarding(request: PlatformQueryRequest) -> Result<Value, String> {
    get_json(
        &path_with_query(ONBOARDING_PATH, &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn native_onboarding_action(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(ONBOARDING_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_sync_conversation(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json(CONVERSATIONS_PATH, &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_delete_conversation(request: PlatformQueryRequest) -> Result<Value, String> {
    request_json(
        Method::DELETE,
        &path_with_query(CONVERSATIONS_PATH, &request.query),
        None,
        request.syntara_token.as_deref(),
        None,
        None,
        None,
        DEFAULT_TIMEOUT,
    )
    .await
}

#[tauri::command]
pub async fn native_delete_course(request: PlatformQueryRequest) -> Result<Value, String> {
    request_json(
        Method::DELETE,
        &path_with_query(COURSES_PATH, &request.query),
        None,
        request.syntara_token.as_deref(),
        None,
        None,
        None,
        DEFAULT_TIMEOUT,
    )
    .await
}

#[tauri::command]
pub async fn native_edit_course(request: PlatformJsonRequest) -> Result<Value, String> {
    request_json(
        Method::PATCH,
        COURSES_PATH,
        Some(&request.payload),
        request.syntara_token.as_deref(),
        Some(&request.request_id),
        request.idempotency_key.as_deref(),
        request.model.as_deref(),
        DEFAULT_TIMEOUT,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::{
        parse_sse_frame, reject_provider_credentials, validate_api_base_url, SseParser,
        DEV_API_BASE_URL,
    };
    use serde_json::json;

    #[test]
    fn parses_sse_across_chunks_and_crlf() {
        let mut parser = SseParser::default();
        assert!(parser.push(b":heartbeat\r\n\r\n").unwrap().len() == 1);
        assert!(parser.push(b"event: text_").unwrap().is_empty());
        let blocks = parser
            .push(b"delta\r\nid: 4\r\ndata: {\"type\":\"text_delta\",\"data\":{\"content\":\"\xe4\xbd\xa0\xe5\xa5\xbd\"}}\r\n\r\n")
            .unwrap();
        let frame = parse_sse_frame(&blocks[0]).unwrap();
        assert_eq!(frame.event.as_deref(), Some("text_delta"));
        assert_eq!(frame.id.as_deref(), Some("4"));
        assert!(frame.data.contains("你好"));
    }

    #[test]
    fn rejects_provider_credentials_recursively() {
        assert!(reject_provider_credentials(&json!({
            "course": {"id": "mat136"},
            "providers": {"openaiApiKey": "secret"}
        }))
        .is_err());
        assert!(reject_provider_credentials(&json!({
            "audio": [{"ttsBaseUrl": "https://example.com"}]
        }))
        .is_err());
        assert!(reject_provider_credentials(&json!({
            "course": {"id": "mat136"},
            "source": {"url": "https://example.com/source.pdf"}
        }))
        .is_ok());
    }

    #[test]
    fn validates_build_profile_base_urls() {
        assert_eq!(
            validate_api_base_url(DEV_API_BASE_URL).is_ok(),
            cfg!(debug_assertions)
        );
        assert!(validate_api_base_url("https://api.example.com").is_ok());
        assert!(validate_api_base_url("http://example.com").is_err());
        assert!(validate_api_base_url("https://user:password@example.com").is_err());
        assert!(validate_api_base_url("https://api.example.com/v1").is_err());
    }
}

#[tauri::command]
pub async fn native_sync_calendar(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json("/api/native/v1/calendar", &request, DEFAULT_TIMEOUT).await
}

#[tauri::command]
pub async fn native_get_general_conversations(
    request: PlatformQueryRequest,
) -> Result<Value, String> {
    get_json(
        &path_with_query("/api/native/v2/general-conversations", &request.query),
        request.syntara_token.as_deref(),
    )
    .await
}
#[tauri::command]
pub async fn native_save_general_conversation(
    request: PlatformJsonRequest,
) -> Result<Value, String> {
    post_json(
        "/api/native/v2/general-conversations",
        &request,
        DEFAULT_TIMEOUT,
    )
    .await
}
#[tauri::command]
pub async fn native_delete_general_conversation(
    request: PlatformQueryRequest,
) -> Result<Value, String> {
    request_json(
        Method::DELETE,
        &path_with_query("/api/native/v2/general-conversations", &request.query),
        None,
        request.syntara_token.as_deref(),
        None,
        None,
        None,
        DEFAULT_TIMEOUT,
    )
    .await
}

#[tauri::command]
pub async fn native_sync_preferences(request: PlatformJsonRequest) -> Result<Value, String> {
    post_json("/api/native/v1/preferences", &request, DEFAULT_TIMEOUT).await
}
