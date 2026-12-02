//! "Host sync on this PC": runs the Lyrix sync server (crate `lyrix-sync`)
//! inside the desktop app, so an iPhone on the same Wi-Fi can sign in to
//! `http://<this PC>:8787` — no cloud service or paid hosting required.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::State;
use tokio::sync::Mutex;

pub const DEFAULT_PORT: u16 = 8787;
/// Desktop-only preferences written by the renderer (`storage_set`).
pub const PREFS_KEY: &str = "lyrix.desktop.v1";

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct HostStatus {
    pub running: bool,
    pub port: u16,
    /// URLs other devices can use (LAN addresses), plus the local one.
    pub urls: Vec<String>,
    pub local_url: Option<String>,
    pub error: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DesktopPrefs {
    #[serde(default)]
    pub host_sync: bool,
    pub host_port: Option<u16>,
}

pub struct SyncHost {
    data_dir: PathBuf,
    #[cfg(feature = "sync-host")]
    server: Mutex<Option<lyrix_sync::RunningServer>>,
    #[cfg(not(feature = "sync-host"))]
    server: Mutex<Option<()>>,
    last_error: Mutex<Option<String>>,
}

impl SyncHost {
    pub fn new(data_dir: PathBuf) -> Self {
        Self { data_dir, server: Mutex::new(None), last_error: Mutex::new(None) }
    }

    #[cfg(feature = "sync-host")]
    pub async fn start(&self, port: u16) -> Result<HostStatus, String> {
        let mut guard = self.server.lock().await;
        if let Some(running) = guard.take() {
            if running.addr.port() == port {
                *guard = Some(running);
                drop(guard);
                return Ok(self.status().await);
            }
            running.stop().await;
        }
        let dir = self.data_dir.join("sync-host");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let secret = lyrix_sync::load_or_create_secret(&dir).map_err(|e| e.to_string())?;
        let config = lyrix_sync::ServerConfig {
            db_path: dir.join("lyrix.db"),
            jwt_secret: secret,
            bind: std::net::SocketAddr::from(([0, 0, 0, 0], port)),
            cors_origin: "*".into(),
        };
        match lyrix_sync::start(config).await {
            Ok(running) => {
                *guard = Some(running);
                *self.last_error.lock().await = None;
            }
            Err(e) => {
                let msg = format!("Couldn't start the sync server on port {port}: {e}");
                *self.last_error.lock().await = Some(msg.clone());
                return Err(msg);
            }
        }
        drop(guard);
        Ok(self.status().await)
    }

    #[cfg(not(feature = "sync-host"))]
    pub async fn start(&self, _port: u16) -> Result<HostStatus, String> {
        Err("This build was compiled without the sync host".into())
    }

    pub async fn stop(&self) {
        #[cfg(feature = "sync-host")]
        if let Some(running) = self.server.lock().await.take() {
            running.stop().await;
        }
        #[cfg(not(feature = "sync-host"))]
        self.server.lock().await.take();
    }

    pub async fn status(&self) -> HostStatus {
        let error = self.last_error.lock().await.clone();
        #[cfg(feature = "sync-host")]
        {
            let guard = self.server.lock().await;
            if let Some(running) = guard.as_ref() {
                let port = running.addr.port();
                let urls = lyrix_sync::lan_addresses().into_iter().map(|ip| format!("http://{ip}:{port}")).collect();
                return HostStatus { running: true, port, urls, local_url: Some(format!("http://127.0.0.1:{port}")), error };
            }
        }
        HostStatus { running: false, port: DEFAULT_PORT, error, ..Default::default() }
    }
}

#[tauri::command]
pub async fn sync_host_status(host: State<'_, SyncHost>) -> Result<HostStatus, String> {
    Ok(host.status().await)
}

#[tauri::command]
pub async fn sync_host_start(host: State<'_, SyncHost>, port: Option<u16>) -> Result<HostStatus, String> {
    host.start(port.unwrap_or(DEFAULT_PORT)).await
}

#[tauri::command]
pub async fn sync_host_stop(host: State<'_, SyncHost>) -> Result<HostStatus, String> {
    host.stop().await;
    Ok(host.status().await)
}
