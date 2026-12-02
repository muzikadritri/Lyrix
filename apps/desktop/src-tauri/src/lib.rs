//! Lyrix for Windows — Tauri 2 backend.
//!
//! The React UI (apps/desktop/src/renderer) talks to these commands through
//! `@tauri-apps/api`. Everything here is local: storage on disk, a tiny HTTP
//! proxy for the public music/lyrics APIs (and YouTube search with the user's
//! own key), tag reading for local files, Windows shell integration, "now
//! playing" from other apps and an optional embedded sync server.

mod http;
mod media;
mod nowplaying;
mod shell;
mod storage;
mod sync_host;

use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{Emitter, Manager, State, WindowEvent};
use tauri_plugin_window_state::StateFlags;

use shell::{ShellState, MAIN};
use storage::Storage;
use sync_host::{DesktopPrefs, SyncHost};

/// Audio files passed on the command line before the UI was ready.
#[derive(Default)]
struct LaunchFiles(Mutex<Vec<String>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    fixtures: bool,
    platform: &'static str,
    supports_material: bool,
    data_dir: String,
    tauri: &'static str,
}

#[tauri::command]
fn app_info(app: tauri::AppHandle, storage: State<'_, Storage>) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        fixtures: std::env::var("LYRIX_FIXTURES").as_deref() == Ok("1"),
        platform: std::env::consts::OS,
        supports_material: shell::supports_material(),
        data_dir: storage.dir.parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
        tauri: tauri::VERSION,
    }
}

#[tauri::command]
fn take_launch_files(files: State<'_, LaunchFiles>) -> Vec<String> {
    std::mem::take(&mut *files.0.lock().unwrap())
}

fn data_dir(app: &tauri::App) -> PathBuf {
    if let Ok(dir) = std::env::var("LYRIX_USER_DATA") {
        if !dir.is_empty() {
            return PathBuf::from(dir);
        }
    }
    app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("Lyrix"))
}

/// Automated UI tests attach over the Chrome DevTools Protocol. The port is
/// opened only in offline fixtures mode (`LYRIX_FIXTURES=1`) and only when
/// `LYRIX_REMOTE_DEBUGGING_PORT` is set, never in normal use.
fn test_debugging_port() -> Option<u16> {
    if std::env::var("LYRIX_FIXTURES").as_deref() != Ok("1") {
        return None;
    }
    std::env::var("LYRIX_REMOTE_DEBUGGING_PORT").ok()?.parse().ok()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut context = tauri::generate_context!();
    if let Some(port) = test_debugging_port() {
        for window in &mut context.config_mut().app.windows {
            // wry's defaults plus the debugging port (WebView2 only).
            window.additional_browser_args = Some(format!(
                "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required --remote-debugging-port={port}"
            ));
        }
    }
    tauri::Builder::default()
        // Must be first: a second launch focuses the running window instead.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            shell::show_main(app);
            for path in media::audio_args(argv) {
                let _ = app.emit_to(MAIN, "open-file", path);
            }
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                // The UI shows the window itself once it has painted.
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(http::Http::new())
        .manage(ShellState::default())
        .manage(LaunchFiles(Mutex::new(media::audio_args(std::env::args()))))
        .manage(nowplaying::NowPlayingState::new(std::env::var("LYRIX_FIXTURES").as_deref() == Ok("1")))
        .setup(|app| {
            let dir = data_dir(app);
            std::fs::create_dir_all(&dir)?;
            let storage = Storage::new(&dir)?;

            // Restore window material + tray before the window is shown.
            let settings = storage.read_json("lyrix.settings.v1").unwrap_or_default();
            let material = settings.get("windowMaterial").and_then(|v| v.as_str()).unwrap_or("mica").to_string();
            let dark = settings.get("theme").and_then(|v| v.as_str()) != Some("light");
            let to_tray = settings.get("minimizeToTray").and_then(|v| v.as_bool()).unwrap_or(false);
            if let Some(window) = app.get_webview_window(MAIN) {
                shell::apply_material(&window, &material, dark);
            }
            app.state::<ShellState>().close_to_tray.store(to_tray, Ordering::Relaxed);
            if to_tray {
                let _ = shell::set_tray(app.handle(), true);
            }

            // Optional embedded sync server, remembered from last time.
            let prefs: DesktopPrefs = storage
                .read_json(sync_host::PREFS_KEY)
                .and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or_default();
            app.manage(SyncHost::new(dir.clone()));
            app.manage(storage);
            if prefs.host_sync {
                let handle = app.handle().clone();
                let port = prefs.host_port.unwrap_or(sync_host::DEFAULT_PORT);
                tauri::async_runtime::spawn(async move {
                    let host = handle.state::<SyncHost>();
                    let _ = host.start(port).await;
                });
            }

            // Safety net: the renderer reveals the window after its first
            // paint. If it never does (script error, very slow WebView2
            // start), show the window anyway so the app never looks dead.
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(5)).await;
                if let Some(window) = handle.get_webview_window(MAIN) {
                    if !window.is_visible().unwrap_or(true) {
                        let _ = window.show();
                    }
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let shell = window.state::<ShellState>();
                if window.label() == MAIN && shell.close_to_tray.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            take_launch_files,
            storage::storage_get,
            storage::storage_set,
            storage::storage_remove,
            http::http_get_json,
            media::read_audio_file,
            shell::set_window_material,
            shell::set_taskbar_progress,
            shell::set_close_to_tray,
            sync_host::sync_host_status,
            sync_host::sync_host_start,
            sync_host::sync_host_stop,
            nowplaying::now_playing,
            nowplaying::now_playing_control,
        ])
        .run(context)
        .expect("error while running Lyrix");
}
