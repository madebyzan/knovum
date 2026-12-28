use tauri::AppHandle;

use crate::foundation::app_error::{AppError, AppErrorCode, AppResult};

use super::contracts::{
    CloudAccountSnapshot, CloudBrowserAuthStart, CloudCampaign, CloudFeatureFlags,
};

async fn require_token() -> AppResult<String> {
    super::read_session_token()
        .await
        .map_err(AppError::internal)?
        .ok_or_else(|| {
            AppError::new(
                AppErrorCode::NotConfigured,
                "Sign in to your Knovum Cloud account first.",
            )
        })
}

fn signed_out_snapshot() -> CloudAccountSnapshot {
    CloudAccountSnapshot {
        signed_in: false,
        current_device_id: None,
        web_account_url: knovum_foundation::cloud::web_endpoint("/account"),
        web_support_url: knovum_foundation::cloud::web_endpoint("/support"),
        user: None,
        entitlements: None,
        devices: Vec::new(),
        flags: CloudFeatureFlags::default(),
    }
}

#[tauri::command]
pub(super) async fn fetch_snapshot(app: AppHandle) -> AppResult<CloudAccountSnapshot> {
    let Some(token) = super::read_session_token()
        .await
        .map_err(AppError::internal)?
    else {
        return Ok(signed_out_snapshot());
    };
    let (me_result, device_id_result) = tokio::join!(
        super::client::fetch_account_me(&token),
        super::read_device_id()
    );
    let me = match me_result {
        Ok(me) => me,
        Err(error) if error.code == AppErrorCode::Forbidden => {
            if let Err(clear_error) = super::clear_session().await {
                log::warn!("Could not clear expired Knovum Cloud session: {clear_error}");
            }
            super::emit_changed(&app);
            return Ok(signed_out_snapshot());
        }
        Err(error) => return Err(error),
    };
    let refresh_token = token.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = super::client::refresh_session(&refresh_token).await {
            log::debug!("Background Knovum Cloud session heartbeat skipped: {error}");
        }
    });
    Ok(CloudAccountSnapshot {
        signed_in: true,
        current_device_id: device_id_result.ok().flatten(),
        web_account_url: knovum_foundation::cloud::web_endpoint("/account"),
        web_support_url: knovum_foundation::cloud::web_endpoint("/support"),
        user: Some(me.user),
        entitlements: Some(me.entitlements),
        devices: me.devices,
        flags: me.flags,
    })
}

#[tauri::command]
pub(super) async fn start_browser_auth(app: AppHandle) -> AppResult<CloudBrowserAuthStart> {
    super::browser_auth::start(&app).await
}

#[tauri::command]
pub(super) async fn complete_auth_code(
    app: AppHandle,
    code: String,
) -> AppResult<CloudAccountSnapshot> {
    super::browser_auth::complete_manual_code(&app, &code).await?;
    fetch_snapshot(app).await
}

#[tauri::command]
pub(super) async fn sign_out(app: AppHandle) -> AppResult<()> {
    let (token, device_id) = tokio::join!(super::read_session_token(), super::read_device_id());
    if let (Some(token), Some(device_id)) = (token.ok().flatten(), device_id.ok().flatten()) {
        if let Err(error) = super::client::revoke_device(&token, &device_id).await {
            log::warn!("Remote device revocation failed during sign-out: {error}");
        }
    }
    super::clear_session().await.map_err(AppError::internal)?;
    super::emit_changed(&app);
    Ok(())
}

#[tauri::command]
pub(super) async fn revoke_device(app: AppHandle, device_id: String) -> AppResult<()> {
    let token = require_token().await?;
    super::client::revoke_device(&token, &device_id).await?;
    let current = super::read_device_id().await.ok().flatten();
    if current.as_deref() == Some(device_id.trim()) {
        super::clear_session().await.map_err(AppError::internal)?;
    }
    super::emit_changed(&app);
    Ok(())
}

#[tauri::command]
pub(super) async fn fetch_campaigns(tier: Option<String>) -> AppResult<Vec<CloudCampaign>> {
    Ok(super::client::fetch_active_campaigns(tier.as_deref()).await)
}
