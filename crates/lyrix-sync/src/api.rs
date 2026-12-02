//! HTTP API — wire-compatible with `SyncClient` in packages/shared/src/sync.ts.

use crate::auth::{self, RateLimiter};
use crate::db::{Db, IncomingChange, UserRow};
use axum::body::Bytes;
use axum::extract::{ConnectInfo, DefaultBodyLimit, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::{json, Value};
use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const SERVER_NAME: &str = "lyrix-sync";
pub const SERVER_VERSION: &str = env!("CARGO_PKG_VERSION");

const MAX_BODY: usize = 4 * 1024 * 1024;
const MAX_CHANGES: usize = 2000;
const MAX_ENTITY_BYTES: usize = 512 * 1024;
const PAGE: i64 = 5000;
const TOKEN_TTL_SECS: i64 = 60 * 60 * 24 * 60;

pub struct AppState {
    pub db: Mutex<Db>,
    pub secret: String,
    pub cors_origin: String,
    pub trust_proxy: bool,
    pub limiter: RateLimiter,
    pub log: Box<dyn Fn(&str) + Send + Sync>,
}

pub type Shared = Arc<AppState>;

/* --------------------------------- Errors -------------------------------- */

pub struct ApiError {
    status: StatusCode,
    code: &'static str,
    message: String,
    retry_after: Option<u64>,
}

impl ApiError {
    fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        Self { status, code, message: message.into(), retry_after: None }
    }
    fn bad(code: &'static str, message: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, code, message)
    }
    fn unauthorized(code: &'static str, message: &str) -> Self {
        Self::new(StatusCode::UNAUTHORIZED, code, message)
    }
    fn internal() -> Self {
        Self::new(StatusCode::INTERNAL_SERVER_ERROR, "internal", "Something went wrong on the server")
    }
}

impl From<rusqlite::Error> for ApiError {
    fn from(_: rusqlite::Error) -> Self {
        ApiError::internal()
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let mut res = (self.status, Json(json!({ "error": { "code": self.code, "message": self.message } }))).into_response();
        if let Some(secs) = self.retry_after {
            if let Ok(v) = HeaderValue::from_str(&secs.to_string()) {
                res.headers_mut().insert(header::RETRY_AFTER, v);
            }
        }
        res
    }
}

type ApiResult = Result<Response, ApiError>;

/* -------------------------------- Helpers -------------------------------- */

fn parse_json(headers: &HeaderMap, body: &Bytes) -> Result<Value, ApiError> {
    let ct = headers.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("");
    if !ct.contains("application/json") {
        return Err(ApiError::new(StatusCode::UNSUPPORTED_MEDIA_TYPE, "unsupported_media_type", "Expected application/json"));
    }
    if body.is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_slice(body).map_err(|_| ApiError::bad("invalid_json", "Request body is not valid JSON"))
}

fn public_user(u: &UserRow) -> Value {
    json!({ "id": u.id, "email": u.email, "displayName": u.display_name, "createdAt": u.created_at })
}

fn client_ip(state: &AppState, headers: &HeaderMap, peer: SocketAddr) -> IpAddr {
    if state.trust_proxy {
        if let Some(ip) = headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(',').next())
            .and_then(|v| v.trim().parse().ok())
        {
            return ip;
        }
    }
    peer.ip()
}

fn rate_limit(state: &AppState, headers: &HeaderMap, peer: SocketAddr) -> Result<(), ApiError> {
    let wait = state.limiter.check(client_ip(state, headers, peer));
    if wait > 0 {
        let mut e = ApiError::new(StatusCode::TOO_MANY_REQUESTS, "rate_limited", "Too many attempts. Try again shortly.");
        e.retry_after = Some(wait);
        return Err(e);
    }
    Ok(())
}

fn authenticate(state: &AppState, headers: &HeaderMap) -> Result<UserRow, ApiError> {
    let header = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).unwrap_or("");
    let token = header
        .strip_prefix("Bearer ")
        .or_else(|| header.strip_prefix("bearer "))
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| ApiError::unauthorized("unauthorized", "Sign in required"))?;
    let expired = || ApiError::unauthorized("invalid_token", "Your session has expired. Please sign in again.");
    let claims = auth::verify_token(token, &state.secret).ok_or_else(expired)?;
    let db = state.db.lock().map_err(|_| ApiError::internal())?;
    let user = db.user_by_id(&claims.sub)?.ok_or_else(expired)?;
    if user.token_version != claims.ver {
        return Err(expired());
    }
    Ok(user)
}

fn trimmed(v: &Value, field: &str, min: usize, max: usize) -> Result<String, ApiError> {
    let s = v.as_str().ok_or_else(|| ApiError::bad("invalid_input", format!("{field} is required")))?.trim().to_string();
    let len = s.chars().count();
    if len < min || len > max {
        return Err(ApiError::bad("invalid_input", format!("{field} must be {min}–{max} characters")));
    }
    Ok(s)
}

fn valid_email(email: &str) -> bool {
    let Some((local, domain)) = email.split_once('@') else { return false };
    if local.is_empty() || domain.contains('@') || email.chars().any(char::is_whitespace) {
        return false;
    }
    match domain.rsplit_once('.') {
        Some((host, tld)) => !host.is_empty() && tld.chars().count() >= 2,
        None => false,
    }
}

fn issue(state: &AppState, user: &UserRow) -> Value {
    json!({ "token": auth::sign_token(&user.id, user.token_version, &state.secret, TOKEN_TTL_SECS), "user": public_user(user) })
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, ApiError> {
    tokio::task::spawn_blocking(f).await.map_err(|_| ApiError::internal())
}

/* -------------------------------- Handlers ------------------------------- */

async fn health() -> Json<Value> {
    Json(json!({ "ok": true, "name": SERVER_NAME, "version": SERVER_VERSION, "time": auth::now_millis() }))
}

async fn register(
    State(state): State<Shared>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult {
    rate_limit(&state, &headers, peer)?;
    let body = parse_json(&headers, &body)?;
    let email = trimmed(&body["email"], "Email", 3, 254)?.to_lowercase();
    if !valid_email(&email) {
        return Err(ApiError::bad("invalid_email", "Enter a valid email address"));
    }
    let password = body["password"].as_str().unwrap_or("").to_string();
    if password.chars().count() < 8 {
        return Err(ApiError::bad("weak_password", "Use a password with at least 8 characters"));
    }
    if password.chars().count() > 200 {
        return Err(ApiError::bad("invalid_input", "That password is too long"));
    }
    let display_name = match body["displayName"].as_str().map(str::trim) {
        Some(n) if !n.is_empty() => trimmed(&body["displayName"], "Display name", 1, 60)?,
        _ => email.split('@').next().unwrap_or("").chars().take(60).collect(),
    };
    let taken = || ApiError::new(StatusCode::CONFLICT, "email_taken", "An account with this email already exists");
    if state.db.lock().map_err(|_| ApiError::internal())?.user_by_email(&email)?.is_some() {
        return Err(taken());
    }
    let password_hash = blocking(move || auth::hash_password(&password)).await?;
    let user = UserRow {
        id: uuid::Uuid::new_v4().to_string(),
        email,
        display_name,
        password_hash,
        created_at: auth::now_millis(),
        token_version: 0,
    };
    state.db.lock().map_err(|_| ApiError::internal())?.insert_user(&user).map_err(|_| taken())?;
    Ok((StatusCode::CREATED, Json(issue(&state, &user))).into_response())
}

async fn login(
    State(state): State<Shared>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult {
    rate_limit(&state, &headers, peer)?;
    let body = parse_json(&headers, &body)?;
    let email = body["email"].as_str().unwrap_or("").trim().to_lowercase();
    let password = body["password"].as_str().unwrap_or("").to_string();
    let user = if email.is_empty() { None } else { state.db.lock().map_err(|_| ApiError::internal())?.user_by_email(&email)? };
    let stored = user.as_ref().map(|u| u.password_hash.clone()).unwrap_or_else(|| auth::dummy_hash().to_string());
    let ok = blocking(move || auth::verify_password(&password, &stored)).await?;
    match user {
        Some(u) if ok => Ok(Json(issue(&state, &u)).into_response()),
        _ => Err(ApiError::unauthorized("invalid_credentials", "Incorrect email or password")),
    }
}

async fn me(State(state): State<Shared>, headers: HeaderMap) -> ApiResult {
    let user = authenticate(&state, &headers)?;
    let items = state.db.lock().map_err(|_| ApiError::internal())?.entity_count(&user.id)?;
    Ok(Json(json!({ "user": public_user(&user), "stats": { "items": items } })).into_response())
}

async fn update_me(State(state): State<Shared>, headers: HeaderMap, body: Bytes) -> ApiResult {
    let mut user = authenticate(&state, &headers)?;
    let body = parse_json(&headers, &body)?;
    let name = trimmed(&body["displayName"], "Display name", 1, 60)?;
    state.db.lock().map_err(|_| ApiError::internal())?.update_display_name(&user.id, &name)?;
    user.display_name = name;
    Ok(Json(json!({ "user": public_user(&user) })).into_response())
}

async fn delete_me(State(state): State<Shared>, headers: HeaderMap) -> ApiResult {
    let user = authenticate(&state, &headers)?;
    state.db.lock().map_err(|_| ApiError::internal())?.delete_user(&user.id)?;
    Ok(Json(json!({ "ok": true })).into_response())
}

async fn sync(State(state): State<Shared>, headers: HeaderMap, body: Bytes) -> ApiResult {
    let user = authenticate(&state, &headers)?;
    let body = parse_json(&headers, &body)?;
    let since = body["since"].as_f64().filter(|v| v.is_finite() && *v >= 0.0).map(|v| v.floor() as i64).unwrap_or(0);
    let empty = Vec::new();
    let raw = body["changes"].as_array().unwrap_or(&empty);
    if raw.len() > MAX_CHANGES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "too_many_changes",
            format!("Send at most {MAX_CHANGES} changes per request"),
        ));
    }

    let mut changes = Vec::with_capacity(raw.len());
    for (i, c) in raw.iter().enumerate() {
        let invalid = |what: &str| ApiError::bad("invalid_change", format!("Change {i} {what}"));
        if !c.is_object() {
            return Err(invalid("is not an object"));
        }
        let kind = c["kind"].as_str().filter(|k| *k == "favorite" || *k == "playlist").ok_or_else(|| invalid("has an unknown kind"))?;
        let id = c["id"].as_str().filter(|s| !s.is_empty() && s.len() <= 256).ok_or_else(|| invalid("has an invalid id"))?;
        let updated_at = c["updatedAt"].as_f64().filter(|v| v.is_finite()).ok_or_else(|| invalid("needs updatedAt"))?.floor() as i64;
        let deleted = c["deleted"].as_bool().unwrap_or(false);
        let data = if deleted {
            None
        } else {
            if !c["data"].is_object() {
                return Err(invalid("is missing data"));
            }
            let s = c["data"].to_string();
            if s.len() > MAX_ENTITY_BYTES {
                return Err(ApiError::new(StatusCode::PAYLOAD_TOO_LARGE, "entity_too_large", format!("Change {i} is too large")));
            }
            Some(s)
        };
        changes.push(IncomingChange { kind: kind.to_string(), id: id.to_string(), updated_at, deleted, data });
    }

    let (applied, rows) = {
        let mut db = state.db.lock().map_err(|_| ApiError::internal())?;
        let applied = db.apply_changes(&user.id, &changes)?;
        (applied, db.changes_since(&user.id, since, PAGE + 1)?)
    };
    let has_more = rows.len() as i64 > PAGE;
    let page = if has_more { &rows[..PAGE as usize] } else { &rows[..] };
    let cursor = page.last().map(|r| r.seq).unwrap_or(since);
    (state.log)(&format!(
        "sync user={} pushed={} applied={} pulled={}",
        &user.id[..8.min(user.id.len())],
        changes.len(),
        applied,
        page.len()
    ));
    let out: Vec<Value> = page
        .iter()
        .map(|r| {
            let data = match (&r.data, r.deleted) {
                (Some(d), false) => serde_json::from_str(d).unwrap_or(Value::Null),
                _ => Value::Null,
            };
            json!({ "kind": r.kind, "id": r.id, "updatedAt": r.updated_at, "deleted": r.deleted, "data": data })
        })
        .collect();
    Ok(Json(json!({ "cursor": cursor, "hasMore": has_more, "serverTime": auth::now_millis(), "changes": out })).into_response())
}

async fn not_found() -> ApiError {
    ApiError::new(StatusCode::NOT_FOUND, "not_found", "Not found")
}

async fn method_not_allowed() -> ApiError {
    ApiError::new(StatusCode::METHOD_NOT_ALLOWED, "method_not_allowed", "Method not allowed")
}

/// CORS, security headers, preflight and request logging for every route.
async fn common_headers(State(state): State<Shared>, req: Request, next: Next) -> Response {
    let method = req.method().clone();
    let path = req.uri().path().to_string();
    let started = std::time::Instant::now();
    let mut res = if method == Method::OPTIONS { StatusCode::NO_CONTENT.into_response() } else { next.run(req).await };
    let h = res.headers_mut();
    let set = |h: &mut HeaderMap, k: &'static str, v: &str| {
        if let Ok(v) = HeaderValue::from_str(v) {
            h.insert(k, v);
        }
    };
    set(h, "access-control-allow-origin", &state.cors_origin);
    set(h, "access-control-allow-headers", "Authorization, Content-Type");
    set(h, "access-control-allow-methods", "GET, POST, PATCH, DELETE, OPTIONS");
    set(h, "access-control-max-age", "600");
    set(h, "cache-control", "no-store");
    set(h, "x-content-type-options", "nosniff");
    set(h, "referrer-policy", "no-referrer");
    if path != "/health" {
        (state.log)(&format!("{} {} {} {}ms", method, path, res.status().as_u16(), started.elapsed().as_millis()));
    }
    res
}

pub fn router(state: Shared) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/v1/auth/register", post(register))
        .route("/v1/auth/login", post(login))
        .route("/v1/me", get(me).patch(update_me).delete(delete_me))
        .route("/v1/sync", post(sync))
        .fallback(not_found)
        .method_not_allowed_fallback(method_not_allowed)
        .layer(DefaultBodyLimit::max(MAX_BODY))
        .layer(middleware::from_fn_with_state(state.clone(), common_headers))
        .with_state(state)
}

pub fn new_state(db: Db, secret: String, cors_origin: String, trust_proxy: bool, auth_rate_limit: u32, log: Box<dyn Fn(&str) + Send + Sync>) -> Shared {
    Arc::new(AppState {
        db: Mutex::new(db),
        secret,
        cors_origin,
        trust_proxy,
        limiter: RateLimiter::new(auth_rate_limit, Duration::from_secs(300)),
        log,
    })
}

#[cfg(test)]
mod tests {
    use super::valid_email;

    #[test]
    fn email_validation() {
        assert!(valid_email("a@example.com"));
        assert!(!valid_email("nope"));
        assert!(!valid_email("a@b.c"));
        assert!(!valid_email("a b@example.com"));
        assert!(!valid_email("@example.com"));
    }
}
