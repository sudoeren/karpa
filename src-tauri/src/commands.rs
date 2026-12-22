use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use karpa_core::{
    CancellationToken, DiscoveredEngine, EngineConfig, Error, ErrorCode, Event, Provider, Request,
    Translation,
};
use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;

use crate::secrets::Secrets;

#[derive(Default)]
pub struct Running(Mutex<HashMap<String, CancellationToken>>);

impl Running {
    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, CancellationToken>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// Use the key typed into the form if there is one, else the stored key.
async fn with_key(mut config: EngineConfig, secrets: &Arc<Secrets>) -> EngineConfig {
    if config.api_key.as_deref().is_none_or(str::is_empty) {
        let (secrets, provider) = (secrets.clone(), config.provider);
        // Credential stores block, possibly on an unlock prompt.
        config.api_key = tauri::async_runtime::spawn_blocking(move || secrets.get(provider))
            .await
            .unwrap_or_default();
    }
    config
}

#[tauri::command]
pub async fn translate(
    id: String,
    config: EngineConfig,
    request: Request,
    on_event: Channel<Event>,
    running: State<'_, Running>,
    secrets: State<'_, Arc<Secrets>>,
) -> Result<Translation, Error> {
    let cancel = CancellationToken::new();
    running.lock().insert(id.clone(), cancel.clone());
    let config = with_key(config, &secrets).await;
    let result = karpa_core::translate(&config, &request, &cancel, &|event| {
        // Fails only when the window is gone; the result is moot then anyway.
        let _ = on_event.send(event);
    })
    .await;
    running.lock().remove(&id);
    result
}

#[tauri::command]
pub fn cancel(id: String, running: State<'_, Running>) {
    if let Some(token) = running.lock().get(&id) {
        token.cancel();
    }
}

#[tauri::command]
pub async fn list_models(
    config: EngineConfig,
    secrets: State<'_, Arc<Secrets>>,
) -> Result<Vec<String>, Error> {
    karpa_core::list_models(&with_key(config, &secrets).await).await
}

#[tauri::command]
pub async fn discover() -> Vec<DiscoveredEngine> {
    karpa_core::discover().await
}

#[tauri::command]
pub fn detect_language(text: String) -> Option<&'static str> {
    karpa_core::language::detect(&text)
}

#[tauri::command]
pub async fn has_key(provider: Provider, secrets: State<'_, Arc<Secrets>>) -> Result<bool, ()> {
    let secrets = Arc::clone(&secrets);
    tauri::async_runtime::spawn_blocking(move || secrets.get(provider).is_some())
        .await
        .map_err(|_| ())
}

#[tauri::command]
pub async fn set_key(
    provider: Provider,
    key: String,
    secrets: State<'_, Arc<Secrets>>,
) -> Result<bool, ()> {
    let secrets = Arc::clone(&secrets);
    tauri::async_runtime::spawn_blocking(move || secrets.set(provider, &key)).await.map_err(|_| ())
}

/// Ask where to save, then write. Returns false if the user backs out.
#[tauri::command]
pub async fn save_file(app: AppHandle, name: String, contents: String) -> Result<bool, Error> {
    let (send, receive) = tauri::async_runtime::channel(1);
    app.dialog().file().set_file_name(name).save_file(move |path| {
        let _ = send.try_send(path);
    });
    let mut receive = receive;
    let Some(path) = receive.recv().await.flatten() else { return Ok(false) };
    let failed = |e: &dyn std::fmt::Display| Error::new(ErrorCode::Rejected, e.to_string());
    let path = path.into_path().map_err(|e| failed(&e))?;
    std::fs::write(path, contents).map_err(|e| failed(&e))?;
    Ok(true)
}

/// The web view may only write to the clipboard while focused; this always works.
#[tauri::command]
pub fn copy_text(app: AppHandle, text: String) -> bool {
    app.clipboard().write_text(text).is_ok()
}
