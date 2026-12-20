use std::sync::Arc;

/// Minimal key-value JSON settings store contract so domain crates stay free of `tauri-plugin-store`.
pub trait SettingsStore: Send + Sync {
    fn get_json(&self, key: &str) -> Result<Option<serde_json::Value>, String>;
    fn set_json(&self, key: &str, value: serde_json::Value) -> Result<(), String>;
}

impl<T: SettingsStore + ?Sized> SettingsStore for &T {
    fn get_json(&self, key: &str) -> Result<Option<serde_json::Value>, String> {
        (**self).get_json(key)
    }

    fn set_json(&self, key: &str, value: serde_json::Value) -> Result<(), String> {
        (**self).set_json(key, value)
    }
}

impl<T: SettingsStore + ?Sized> SettingsStore for Arc<T> {
    fn get_json(&self, key: &str) -> Result<Option<serde_json::Value>, String> {
        (**self).get_json(key)
    }

    fn set_json(&self, key: &str, value: serde_json::Value) -> Result<(), String> {
        (**self).set_json(key, value)
    }
}
