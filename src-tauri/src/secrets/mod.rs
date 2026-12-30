use crate::foundation::app_error::AppError;
mod store;

use std::sync::{Arc, OnceLock};

use knovum_foundation::host_ports::SecretStore;

use sqlx::SqlitePool;
use tauri::{plugin::TauriPlugin, AppHandle, Wry};
use tokio::sync::OnceCell;

const MAX_SECRET_KEY_LENGTH: usize = 128;
const WEBVIEW_READABLE_KEY_PREFIX: &str = "spaces.credential:";
const WEBVIEW_MUTABLE_KEY_PREFIXES: &[&str] = &[
    "spaces.credential:",
    "integrations.ai.connections.",
    "ai.provider.",
    "integrations.storage.object-storage.",
];
static APP: OnceLock<AppHandle> = OnceLock::new();
static DATABASE: OnceCell<SqlitePool> = OnceCell::const_new();

pub(crate) fn install(app: &AppHandle) -> Result<(), String> {
    APP.set(app.clone())
        .map_err(|_| "secret database was initialized twice".to_owned())
}

fn is_webview_readable_key(secret_key: &str) -> bool {
    secret_key
        .strip_prefix(WEBVIEW_READABLE_KEY_PREFIX)
        .is_some_and(|rest| !rest.is_empty())
}

fn is_webview_mutable_key(secret_key: &str) -> bool {
    WEBVIEW_MUTABLE_KEY_PREFIXES.iter().any(|prefix| {
        secret_key
            .strip_prefix(prefix)
            .is_some_and(|rest| !rest.is_empty())
    })
}

fn require_webview_mutable_key(secret_key: &str) -> Result<(), AppError> {
    if !is_webview_mutable_key(secret_key) {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::Forbidden,
            "This credential namespace is managed internally and cannot be accessed from the renderer",
        ));
    }
    Ok(())
}

fn validate_key(secret_key: &str) -> Result<(), String> {
    let valid = !secret_key.is_empty()
        && secret_key.len() <= MAX_SECRET_KEY_LENGTH
        && secret_key
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"._:-".contains(&byte));

    if valid {
        Ok(())
    } else {
        Err("secret key must contain only letters, numbers, '.', '_', ':', or '-'".into())
    }
}

async fn database() -> Result<&'static SqlitePool, String> {
    let app = APP
        .get()
        .ok_or_else(|| "secret database is not initialized".to_owned())?;
    DATABASE.get_or_try_init(|| store::open(app)).await
}

pub(crate) async fn read_secret(secret_key: &str) -> Result<Option<String>, String> {
    validate_key(secret_key)?;
    store::get(database().await?, secret_key).await
}

pub(crate) async fn is_secret_configured(secret_key: &str) -> Result<bool, String> {
    validate_key(secret_key)?;
    store::is_configured(database().await?, secret_key).await
}

pub(crate) async fn write_secret(secret_key: &str, secret: &str) -> Result<(), String> {
    validate_key(secret_key)?;
    store::set(database().await?, secret_key, secret).await
}

pub(crate) async fn remove_secret(secret_key: &str) -> Result<(), String> {
    validate_key(secret_key)?;
    store::delete(database().await?, secret_key).await
}

pub(crate) struct HostSecretStore;

impl HostSecretStore {
    pub(crate) fn shared() -> Arc<dyn SecretStore> {
        Arc::new(Self)
    }
}

#[async_trait::async_trait]
impl SecretStore for HostSecretStore {
    async fn read_secret(&self, key: &str) -> Result<Option<String>, String> {
        read_secret(key).await
    }

    async fn is_secret_configured(&self, key: &str) -> Result<bool, String> {
        is_secret_configured(key).await
    }

    async fn write_secret(&self, key: &str, value: &str) -> Result<(), String> {
        write_secret(key, value).await
    }

    async fn remove_secret(&self, key: &str) -> Result<(), String> {
        remove_secret(key).await
    }
}

#[tauri::command]
pub async fn get(secret_key: String) -> Result<Option<String>, AppError> {
    if !is_webview_readable_key(&secret_key) {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::Forbidden,
            "This credential cannot be read back into the renderer",
        ));
    }
    Ok((read_secret(&secret_key).await)?)
}

#[tauri::command]
pub async fn inspect(secret_key: String) -> Result<bool, AppError> {
    require_webview_mutable_key(&secret_key)?;
    Ok(is_secret_configured(&secret_key).await?)
}

#[tauri::command]
pub async fn set(secret_key: String, secret: String) -> Result<(), AppError> {
    require_webview_mutable_key(&secret_key)?;
    Ok(write_secret(&secret_key, &secret).await?)
}

#[tauri::command]
pub async fn delete(secret_key: String) -> Result<(), AppError> {
    require_webview_mutable_key(&secret_key)?;
    Ok(remove_secret(&secret_key).await?)
}

pub fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("secrets")
        .invoke_handler(tauri::generate_handler![get, inspect, set, delete])
        .build()
}

#[cfg(test)]
mod tests;
