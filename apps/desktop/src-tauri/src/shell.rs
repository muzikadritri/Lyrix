//! Windows shell integration: Mica/Acrylic window material, taskbar progress,
//! and the notification-area (tray) icon used by "close to tray".

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::window::{Effect, EffectsBuilder, ProgressBarState, ProgressBarStatus};
use tauri::{AppHandle, Manager, Runtime, State, WebviewWindow};

pub const MAIN: &str = "main";
const TRAY_ID: &str = "lyrix-tray";

#[derive(Default)]
pub struct ShellState {
    pub close_to_tray: AtomicBool,
}

/// Mica and Acrylic need the DWM system-backdrop API (Windows 11, build 22000+).
pub fn supports_material() -> bool {
    #[cfg(windows)]
    {
        windows_version::OsVersion::current().build >= 22000
    }
    #[cfg(not(windows))]
    {
        false
    }
}

pub fn apply_material<R: Runtime>(window: &WebviewWindow<R>, material: &str, dark: bool) {
    if !supports_material() {
        return;
    }
    let effect = match material {
        "mica" if dark => Some(Effect::MicaDark),
        "mica" => Some(Effect::MicaLight),
        "acrylic" => Some(Effect::Acrylic),
        _ => None,
    };
    let _ = match effect {
        Some(e) => window.set_effects(EffectsBuilder::new().effect(e).build()),
        None => window.set_effects(None),
    };
}

pub fn show_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn toggle_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window(MAIN) {
        if w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) {
            let _ = w.hide();
        } else {
            show_main(app);
        }
    }
}

pub fn set_tray<R: Runtime>(app: &AppHandle<R>, enabled: bool) -> tauri::Result<()> {
    if !enabled {
        let _ = app.remove_tray_by_id(TRAY_ID);
        return Ok(());
    }
    if app.tray_by_id(TRAY_ID).is_some() {
        return Ok(());
    }
    let show = MenuItem::with_id(app, "show", "Show Lyrix", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Lyrix", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &sep, &quit])?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("Lyrix")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                toggle_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/* -------------------------------- Commands -------------------------------- */

#[tauri::command]
pub fn set_window_material(window: WebviewWindow, material: String, theme: Option<String>) {
    let dark = theme.as_deref() != Some("light");
    apply_material(&window, &material, dark);
}

/// `progress` 0..1 shows a bar on the taskbar button; `null` hides it.
#[tauri::command]
pub fn set_taskbar_progress(window: WebviewWindow, progress: Option<f64>, paused: Option<bool>) {
    let state = match progress {
        Some(p) => ProgressBarState {
            status: Some(if paused.unwrap_or(false) { ProgressBarStatus::Paused } else { ProgressBarStatus::Normal }),
            progress: Some((p.clamp(0.0, 1.0) * 100.0).round() as u64),
        },
        None => ProgressBarState { status: Some(ProgressBarStatus::None), progress: None },
    };
    let _ = window.set_progress_bar(state);
}

#[tauri::command]
pub fn set_close_to_tray(app: AppHandle, shell: State<'_, ShellState>, enabled: bool) -> Result<(), String> {
    shell.close_to_tray.store(enabled, Ordering::Relaxed);
    set_tray(&app, enabled).map_err(|e| e.to_string())
}
