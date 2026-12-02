//! Password hashing (scrypt), HS256 tokens and a small per-IP rate limiter.

use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use base64::Engine;
use hmac::{Hmac, Mac};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use subtle::ConstantTimeEq;
use unicode_normalization::UnicodeNormalization;

const LOG_N: u8 = 14; // N = 16384
const R: u32 = 8;
const P: u32 = 1;
const KEY_LEN: usize = 64;

fn derive(password: &str, salt: &[u8], log_n: u8, r: u32, p: u32, len: usize) -> Option<Vec<u8>> {
    let normalized: String = password.nfkc().collect();
    let params = scrypt::Params::new(log_n, r, p, len).ok()?;
    let mut out = vec![0u8; len];
    scrypt::scrypt(normalized.as_bytes(), salt, &params, &mut out).ok()?;
    Some(out)
}

/// `scrypt$N$r$p$saltB64$hashB64` (same format as the original Node server).
pub fn hash_password(password: &str) -> String {
    let mut salt = [0u8; 16];
    rand::rngs::OsRng.fill_bytes(&mut salt);
    let key = derive(password, &salt, LOG_N, R, P, KEY_LEN).expect("valid scrypt params");
    format!("scrypt${}${}${}${}${}", 1u32 << LOG_N, R, P, STANDARD.encode(salt), STANDARD.encode(key))
}

pub fn verify_password(password: &str, stored: &str) -> bool {
    let parts: Vec<&str> = stored.split('$').collect();
    if parts.len() != 6 || parts[0] != "scrypt" {
        return false;
    }
    let (Ok(n), Ok(r), Ok(p)) = (parts[1].parse::<u32>(), parts[2].parse::<u32>(), parts[3].parse::<u32>()) else {
        return false;
    };
    if !n.is_power_of_two() || n < 2 {
        return false;
    }
    let (Ok(salt), Ok(expected)) = (STANDARD.decode(parts[4]), STANDARD.decode(parts[5])) else {
        return false;
    };
    let log_n = n.trailing_zeros() as u8;
    match derive(password, &salt, log_n, r, p, expected.len()) {
        Some(key) => key.ct_eq(&expected).into(),
        None => false,
    }
}

/// Compared against when the email is unknown, so timing doesn't reveal accounts.
pub fn dummy_hash() -> &'static str {
    static DUMMY: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    DUMMY.get_or_init(|| hash_password("lyrix-dummy-password"))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Claims {
    pub sub: String,
    pub ver: i64,
    pub iat: i64,
    pub exp: i64,
}

pub fn now_secs() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

pub fn now_millis() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn sign(secret: &str, message: &str) -> Vec<u8> {
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("hmac accepts any key length");
    mac.update(message.as_bytes());
    mac.finalize().into_bytes().to_vec()
}

pub fn sign_token(sub: &str, ver: i64, secret: &str, ttl_secs: i64) -> String {
    let now = now_secs();
    let header = URL_SAFE_NO_PAD.encode(br#"{"alg":"HS256","typ":"JWT"}"#);
    let claims = Claims { sub: sub.to_string(), ver, iat: now, exp: now + ttl_secs };
    let payload = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&claims).expect("claims serialize"));
    let signing_input = format!("{header}.{payload}");
    let sig = URL_SAFE_NO_PAD.encode(sign(secret, &signing_input));
    format!("{signing_input}.{sig}")
}

pub fn verify_token(token: &str, secret: &str) -> Option<Claims> {
    let mut parts = token.split('.');
    let (header, payload, sig) = (parts.next()?, parts.next()?, parts.next()?);
    if parts.next().is_some() {
        return None;
    }
    let given = URL_SAFE_NO_PAD.decode(sig).ok()?;
    let expected = sign(secret, &format!("{header}.{payload}"));
    if !bool::from(given.ct_eq(&expected)) {
        return None;
    }
    let head: serde_json::Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(header).ok()?).ok()?;
    if head.get("alg").and_then(|a| a.as_str()) != Some("HS256") {
        return None;
    }
    let claims: Claims = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(payload).ok()?).ok()?;
    if claims.exp < now_secs() {
        return None;
    }
    Some(claims)
}

pub fn random_secret() -> String {
    let mut bytes = [0u8; 48];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

/// Fixed-window limiter keyed by client IP.
pub struct RateLimiter {
    limit: u32,
    window: Duration,
    hits: Mutex<HashMap<IpAddr, (u32, Instant)>>,
}

impl RateLimiter {
    pub fn new(limit: u32, window: Duration) -> Self {
        Self { limit, window, hits: Mutex::new(HashMap::new()) }
    }

    /// Seconds to wait, or 0 when the request is allowed.
    pub fn check(&self, ip: IpAddr) -> u64 {
        let now = Instant::now();
        let mut hits = self.hits.lock().unwrap_or_else(|e| e.into_inner());
        if hits.len() > 10_000 {
            hits.retain(|_, (_, reset)| *reset > now);
        }
        let entry = hits.entry(ip).or_insert((0, now + self.window));
        if entry.1 <= now {
            *entry = (0, now + self.window);
        }
        entry.0 += 1;
        if entry.0 > self.limit {
            entry.1.saturating_duration_since(now).as_secs().max(1)
        } else {
            0
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_round_trip() {
        let h = hash_password("correct horse");
        assert!(h.starts_with("scrypt$16384$8$1$"));
        assert!(verify_password("correct horse", &h));
        assert!(!verify_password("wrong horse", &h));
        assert!(!verify_password("x", "garbage"));
    }

    #[test]
    fn verifies_hashes_from_the_node_server_format() {
        // Produced by Node's crypto.scryptSync("password123", "lyrixfixturesalt", 64, { N: 16384, r: 8, p: 1 }).
        let node = "scrypt$16384$8$1$bHlyaXhmaXh0dXJlc2FsdA==$xYnDhqj/zNBq+KHy6/l8KcvZ+wP98zgGGpiwBp8D0FKaOnELzglStqU5bDoMy9G7secazdkWvIlm9xYlauqJUQ==";
        assert!(verify_password("password123", node));
        assert!(!verify_password("password124", node));
    }

    #[test]
    fn token_round_trip_and_tamper() {
        let t = sign_token("user-1", 0, "secret", 60);
        let c = verify_token(&t, "secret").unwrap();
        assert_eq!(c.sub, "user-1");
        assert!(verify_token(&t, "other").is_none());
        let mut parts: Vec<String> = t.split('.').map(String::from).collect();
        parts[1] = URL_SAFE_NO_PAD.encode(br#"{"sub":"evil","ver":0,"iat":0,"exp":99999999999}"#);
        assert!(verify_token(&parts.join("."), "secret").is_none());
        assert!(verify_token(&sign_token("u", 0, "secret", -10), "secret").is_none());
    }

    #[test]
    fn rate_limiter_blocks_after_limit() {
        let rl = RateLimiter::new(2, Duration::from_secs(60));
        let ip: IpAddr = "127.0.0.1".parse().unwrap();
        assert_eq!(rl.check(ip), 0);
        assert_eq!(rl.check(ip), 0);
        assert!(rl.check(ip) > 0);
    }
}
