//! GET-JSON proxy for the renderer. Running requests here avoids CORS and
//! lets us send a real User-Agent; the host allowlist stops a compromised
//! renderer from using the app as a general-purpose proxy.

use std::collections::HashMap;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::State;

/// (host, path prefix) pairs the renderer may fetch.
const ALLOWED: &[(&str, &str)] = &[
    ("itunes.apple.com", "/"),
    ("rss.applemarketingtools.com", "/"),
    ("lrclib.net", "/"),
    // YouTube Data API v3 (finding full songs, with the user's own free key).
    ("www.googleapis.com", "/youtube/v3/"),
];
const USER_AGENT: &str = concat!("Lyrix/", env!("CARGO_PKG_VERSION"), " (music lyrics app; Windows & iOS)");

pub struct Http {
    client: reqwest::Client,
}

impl Http {
    pub fn new() -> Self {
        let client = reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .timeout(Duration::from_secs(15))
            .connect_timeout(Duration::from_secs(8))
            .build()
            .expect("HTTP client");
        Self { client }
    }
}

#[derive(Serialize)]
pub struct HttpResult {
    /// HTTP status; 0 = network failure (offline, DNS, timeout); 403 = blocked host.
    status: u16,
    data: Value,
}

fn allowed(url: &str) -> bool {
    match url::Url::parse(url) {
        Ok(u) => {
            u.scheme() == "https"
                && u.port().is_none()
                && u.host_str().is_some_and(|h| ALLOWED.iter().any(|(host, prefix)| h == *host && u.path().starts_with(prefix)))
        }
        Err(_) => false,
    }
}

#[tauri::command]
pub async fn http_get_json(http: State<'_, Http>, url: String, headers: Option<HashMap<String, String>>) -> Result<HttpResult, String> {
    if !allowed(&url) {
        return Ok(HttpResult { status: 403, data: Value::Null });
    }
    let mut req = http.client.get(&url).header("Accept", "application/json");
    for (k, v) in headers.unwrap_or_default() {
        let safe_key = !k.is_empty() && k.len() <= 40 && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
        if safe_key && v.len() < 300 && !k.eq_ignore_ascii_case("host") {
            req = req.header(k, v);
        }
    }
    match req.send().await {
        Ok(res) => {
            let status = res.status().as_u16();
            let data = match res.bytes().await {
                Ok(body) => serde_json::from_slice(&body).unwrap_or(Value::Null),
                Err(_) => Value::Null,
            };
            Ok(HttpResult { status, data })
        }
        Err(_) => Ok(HttpResult { status: 0, data: Value::Null }),
    }
}

#[cfg(test)]
mod tests {
    use super::allowed;

    #[test]
    fn allowlist() {
        assert!(allowed("https://lrclib.net/api/get?track_name=x"));
        assert!(allowed("https://itunes.apple.com/search?term=x"));
        assert!(!allowed("http://lrclib.net/api/get"));
        assert!(!allowed("https://evil.example.com/"));
        assert!(!allowed("https://lrclib.net.evil.com/"));
        assert!(!allowed("not a url"));
        assert!(allowed("https://www.googleapis.com/youtube/v3/search?q=x&key=k"));
        assert!(!allowed("https://www.googleapis.com/drive/v3/files"));
        assert!(!allowed("https://www.googleapis.com:8443/youtube/v3/search"));
    }
}
