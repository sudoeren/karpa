//! Quick translate: bring Karpa up with whatever is on the clipboard.
//!
//! Triggered by a global shortcut, or by running `karpa --clipboard`, which a
//! desktop environment can bind to a key where apps may not grab one (Wayland).

use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

const FLAG: &str = "--clipboard";
const EVENT: &str = "quick-translate";

/// Set when Karpa itself was started with the flag, until the UI picks it up.
pub struct Pending(Mutex<bool>);

impl Pending {
    pub fn from_args() -> Self {
        Self(Mutex::new(requested(&std::env::args().collect::<Vec<_>>())))
    }
}

pub fn requested(args: &[String]) -> bool {
    args.iter().skip(1).any(|arg| arg == FLAG)
}

pub fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn clipboard(app: &AppHandle) -> Option<String> {
    app.clipboard().read_text().ok().filter(|text| !text.trim().is_empty())
}

pub fn translate_clipboard(app: &AppHandle) {
    if let Some(text) = clipboard(app) {
        let _ = app.emit(EVENT, text);
    }
}

#[tauri::command]
pub fn take_quick_text(app: AppHandle, pending: State<'_, Pending>) -> Option<String> {
    let mut pending = pending.0.lock().unwrap_or_else(|e| e.into_inner());
    std::mem::take(&mut *pending).then(|| clipboard(&app)).flatten()
}

/// Whether global shortcuts can work here. Wayland does not let apps grab keys.
#[tauri::command]
pub fn shortcut_support() -> bool {
    !(cfg!(target_os = "linux") && std::env::var_os("WAYLAND_DISPLAY").is_some())
}

/// Register the shortcut, or remove it when `keys` is `None`.
#[tauri::command]
pub fn set_shortcut(app: AppHandle, keys: Option<String>) -> Result<(), String> {
    let shortcuts = app.global_shortcut();
    shortcuts.unregister_all().map_err(|e| e.to_string())?;
    let Some(keys) = keys else { return Ok(()) };
    shortcuts
        .on_shortcut(keys.as_str(), |app, _, event| {
            if event.state == ShortcutState::Pressed {
                show(app);
                translate_clipboard(app);
            }
        })
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_real_arguments_count() {
        let args = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert!(requested(&args(&["karpa", "--clipboard"])));
        assert!(!requested(&args(&["--clipboard"])));
        assert!(!requested(&args(&["karpa"])));
    }
}
