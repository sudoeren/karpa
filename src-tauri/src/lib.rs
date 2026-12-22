mod commands;
mod quick;
mod secrets;

use std::sync::Arc;

pub fn run() {
    #[cfg(target_os = "linux")]
    avoid_blank_window_on_nvidia();

    tauri::Builder::default()
        // Must come first: a second launch only forwards its arguments.
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            quick::show(app);
            if quick::requested(&args) {
                quick::translate_clipboard(app);
            }
        }))
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(Arc::new(secrets::Secrets::default()))
        .manage(commands::Running::default())
        .manage(quick::Pending::from_args())
        .invoke_handler(tauri::generate_handler![
            commands::translate,
            commands::cancel,
            commands::list_models,
            commands::discover,
            commands::detect_language,
            commands::has_key,
            commands::set_key,
            commands::save_file,
            commands::copy_text,
            quick::take_quick_text,
            quick::set_shortcut,
            quick::shortcut_support,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Karpa");
}

/// WebKitGTK's DMA-BUF renderer shows an empty window with NVIDIA's driver.
/// Respect the variable if the user has set it either way.
#[cfg(target_os = "linux")]
fn avoid_blank_window_on_nvidia() {
    const VARIABLE: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";
    if std::env::var_os(VARIABLE).is_none()
        && std::path::Path::new("/proc/driver/nvidia/version").exists()
    {
        std::env::set_var(VARIABLE, "1");
    }
}
