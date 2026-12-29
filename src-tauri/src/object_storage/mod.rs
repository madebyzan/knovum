pub(crate) mod settings;
mod transfer;

use std::sync::OnceLock;

use tauri::{plugin::TauriPlugin, AppHandle, Wry};

use crate::foundation::app_error::{AppError, AppResult};

pub use settings::ObjectStorageSettings;

static APP: OnceLock<AppHandle> = OnceLock::new();

pub(crate) fn install(app: &AppHandle) -> Result<(), String> {
    APP.set(app.clone())
        .map_err(|_| "object storage was initialized twice".to_owned())
}

fn app() -> AppResult<&'static AppHandle> {
    APP.get()
        .ok_or_else(|| AppError::internal("Object storage is not initialized"))
}

async fn has_custom_storage() -> bool {
    let Ok(handle) = app() else {
        return false;
    };
    settings::load(handle).is_ok() && settings::read_credentials().await.is_ok()
}

/// True when either user-configured object storage or a Knovum Cloud session
/// is available to host temporary media for cloud models or publishing.
pub async fn available() -> bool {
    has_custom_storage().await || crate::cloud_account::has_session().await
}

/// Uploads media for a cloud model or publishing export and returns a public
/// URL to reference. Prefers user-configured S3/R2 when set up, falling back
/// to Knovum Cloud temporary R2 staging (24h auto-expiry) when signed in.
pub async fn upload_media(bytes: Vec<u8>, media_type: &str) -> AppResult<String> {
    if has_custom_storage().await {
        return transfer::upload_media(bytes, media_type).await;
    }
    if crate::cloud_account::has_session().await {
        return crate::cloud_account::upload_temp_media(bytes, media_type).await;
    }
    transfer::upload_media(bytes, media_type).await
}

pub fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("object-storage")
        .invoke_handler(tauri::generate_handler![
            settings::validate_settings,
            transfer::check_connection,
        ])
        .build()
}
