mod browser_auth;
mod client;
mod commands;
pub(crate) mod contracts;
mod media;

#[cfg(test)]
mod tests;

use std::sync::Arc;

use knovum_foundation::cloud::{DEVICE_ID_SECRET_KEY, SESSION_TOKEN_SECRET_KEY};
use tauri::{
    plugin::{Builder, TauriPlugin},
    AppHandle, Emitter, Manager, Wry,
};
use tokio::sync::Mutex;

pub(crate) struct WindowFocusHook(pub fn(&AppHandle) -> Result<(), String>);

#[derive(Default)]
pub(crate) struct CloudAccountState {
    pending_browser_auth: Arc<Mutex<Option<browser_auth::PendingBrowserAuth>>>,
}

pub(crate) fn plugin() -> TauriPlugin<Wry> {
    Builder::new("cloud-account")
        .invoke_handler(tauri::generate_handler![
            commands::fetch_snapshot,
            commands::start_browser_auth,
            commands::complete_auth_code,
            commands::sign_out,
            commands::revoke_device,
            commands::fetch_campaigns,
        ])
        .build()
}

pub(crate) fn install(app: &AppHandle) {
    app.manage(CloudAccountState::default());
}

pub(crate) fn emit_changed(app: &AppHandle) {
    let _ = app.emit(crate::foundation::tauri_events::CLOUD_ACCOUNT_CHANGED, ());
}

pub(crate) fn focus_main_window(app: &AppHandle) {
    if let Some(hook) = app.try_state::<WindowFocusHook>() {
        let _ = (hook.0)(app);
    }
}

pub(crate) fn default_device_name() -> String {
    let host = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());
    match host {
        Some(name) => format!("Knovum Desktop ({name})")
            .chars()
            .take(80)
            .collect(),
        None => format!("Knovum Desktop ({})", std::env::consts::OS),
    }
}

pub(crate) async fn store_session(access_token: &str, device_id: &str) -> Result<(), String> {
    crate::secrets::write_secret(SESSION_TOKEN_SECRET_KEY, access_token).await?;
    crate::secrets::write_secret(DEVICE_ID_SECRET_KEY, device_id).await
}

pub(crate) async fn clear_session() -> Result<(), String> {
    let token_result = crate::secrets::remove_secret(SESSION_TOKEN_SECRET_KEY).await;
    if let Err(error) = crate::secrets::remove_secret(DEVICE_ID_SECRET_KEY).await {
        log::warn!("Could not remove stored Knovum Cloud device identifier: {error}");
    }
    token_result
}

pub(crate) async fn read_session_token() -> Result<Option<String>, String> {
    Ok(crate::secrets::read_secret(SESSION_TOKEN_SECRET_KEY)
        .await?
        .filter(|value| !value.trim().is_empty()))
}

pub(crate) async fn read_device_id() -> Result<Option<String>, String> {
    Ok(crate::secrets::read_secret(DEVICE_ID_SECRET_KEY)
        .await?
        .filter(|value| !value.trim().is_empty()))
}

pub(crate) async fn has_session() -> bool {
    read_session_token().await.ok().flatten().is_some()
}

pub(crate) async fn upload_temp_media(
    bytes: Vec<u8>,
    media_type: &str,
) -> crate::foundation::app_error::AppResult<String> {
    let token = read_session_token()
        .await
        .map_err(crate::foundation::app_error::AppError::internal)?
        .ok_or_else(|| {
            crate::foundation::app_error::AppError::new(
                crate::foundation::app_error::AppErrorCode::NotConfigured,
                "Sign in to Knovum Cloud or configure object storage to host media.",
            )
        })?;
    media::upload_temp_media(&token, bytes, media_type).await
}
