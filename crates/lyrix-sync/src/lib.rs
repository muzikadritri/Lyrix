//! Lyrix sync server: accounts plus favorites/playlist sync with last-write-wins.
//!
//! Runs standalone (`lyrix-sync` binary, Docker) or embedded in the Windows
//! app ("Host sync on this PC"), so syncing needs no paid hosting.

pub mod api;
pub mod auth;
pub mod db;

use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

pub use api::{SERVER_NAME, SERVER_VERSION};

/// Minimal configuration (used by the desktop app).
#[derive(Debug, Clone)]
pub struct ServerConfig {
    pub db_path: PathBuf,
    pub jwt_secret: String,
    pub bind: SocketAddr,
    pub cors_origin: String,
}

/// Extra knobs for the standalone server.
pub struct ServerOptions {
    pub trust_proxy: bool,
    pub auth_rate_limit: u32,
    pub log: Box<dyn Fn(&str) + Send + Sync>,
    /// Use an in-memory database (tests).
    pub in_memory: bool,
}

impl Default for ServerOptions {
    fn default() -> Self {
        Self { trust_proxy: false, auth_rate_limit: 30, log: Box::new(|_| {}), in_memory: false }
    }
}

/// A server running on the current Tokio runtime.
pub struct RunningServer {
    pub addr: SocketAddr,
    shutdown: Option<oneshot::Sender<()>>,
    task: Option<JoinHandle<()>>,
}

impl RunningServer {
    /// Stop accepting connections and wait for in-flight requests to finish.
    pub async fn stop(mut self) {
        if let Some(tx) = self.shutdown.take() {
            let _ = tx.send(());
        }
        if let Some(task) = self.task.take() {
            let _ = task.await;
        }
    }

    /// Wait until the server exits (standalone binary).
    pub async fn wait(mut self) {
        if let Some(task) = self.task.take() {
            let _ = task.await;
        }
    }

    /// Ask the server to shut down without waiting.
    pub fn shutdown_handle(&mut self) -> Option<oneshot::Sender<()>> {
        self.shutdown.take()
    }
}

pub async fn start(config: ServerConfig) -> anyhow::Result<RunningServer> {
    start_with_options(config, ServerOptions::default()).await
}

pub async fn start_with_options(config: ServerConfig, options: ServerOptions) -> anyhow::Result<RunningServer> {
    let db = if options.in_memory { db::Db::open_in_memory()? } else { db::Db::open(&config.db_path)? };
    let state = api::new_state(db, config.jwt_secret, config.cors_origin, options.trust_proxy, options.auth_rate_limit, options.log);
    let app = api::router(state);
    let listener = tokio::net::TcpListener::bind(config.bind).await?;
    let addr = listener.local_addr()?;
    let (tx, rx) = oneshot::channel::<()>();
    let task = tokio::spawn(async move {
        let _ = axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>())
            .with_graceful_shutdown(async {
                let _ = rx.await;
            })
            .await;
    });
    Ok(RunningServer { addr, shutdown: Some(tx), task: Some(task) })
}

/// Read `<dir>/jwt-secret`, creating it with a random value on first run.
pub fn load_or_create_secret(dir: &Path) -> std::io::Result<String> {
    std::fs::create_dir_all(dir)?;
    let file = dir.join("jwt-secret");
    if let Ok(existing) = std::fs::read_to_string(&file) {
        let s = existing.trim().to_string();
        if s.len() >= 32 {
            return Ok(s);
        }
    }
    let secret = auth::random_secret();
    std::fs::write(&file, &secret)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600));
    }
    Ok(secret)
}

/// Private IPv4 addresses of this machine, i.e. what a phone on the same Wi-Fi can reach.
pub fn lan_addresses() -> Vec<IpAddr> {
    let mut out: Vec<IpAddr> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter(|i| !i.is_loopback())
        .map(|i| i.ip())
        .filter(|ip| match ip {
            IpAddr::V4(v4) => v4.is_private() || (v4.octets()[0] == 100 && (64..128).contains(&v4.octets()[1])), // RFC1918 + CGNAT (Tailscale)
            IpAddr::V6(_) => false,
        })
        .collect();
    out.sort();
    out.dedup();
    out
}
