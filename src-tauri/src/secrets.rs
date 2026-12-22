//! API keys live in the operating system's credential store and never reach
//! the web view. Without a store (a minimal Linux session, say) they are kept
//! in memory until Karpa closes.

use std::collections::HashMap;
use std::sync::Mutex;

use karpa_core::Provider;
use keyring::Entry;

const SERVICE: &str = "app.karpa.translator";

#[derive(Default)]
pub struct Secrets {
    /// Read once per run so the system does not prompt for every translation.
    cache: Mutex<HashMap<Provider, Option<String>>>,
}

impl Secrets {
    pub fn get(&self, provider: Provider) -> Option<String> {
        let mut cache = self.cache.lock().unwrap_or_else(|e| e.into_inner());
        cache
            .entry(provider)
            .or_insert_with(|| entry(provider).and_then(|e| e.get_password().ok()))
            .clone()
    }

    /// Store or, with an empty value, forget a key. Returns whether the change
    /// will survive a restart.
    pub fn set(&self, provider: Provider, key: &str) -> bool {
        let key = key.trim();
        let entry = entry(provider);
        let (value, persisted) = if key.is_empty() {
            let removed = entry.is_some_and(|e| {
                matches!(e.delete_credential(), Ok(()) | Err(keyring::Error::NoEntry))
            });
            (None, removed)
        } else {
            (Some(key.to_owned()), entry.is_some_and(|e| e.set_password(key).is_ok()))
        };
        self.cache.lock().unwrap_or_else(|e| e.into_inner()).insert(provider, value);
        persisted
    }
}

fn entry(provider: Provider) -> Option<Entry> {
    let account = serde_json::to_value(provider).ok()?;
    Entry::new(SERVICE, account.as_str()?).ok()
}
