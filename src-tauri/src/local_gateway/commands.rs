use tauri::{AppHandle, Manager};

use super::{
    audit::{self, AuditEvent},
    bridge, companion_extension,
    contracts::{
        CompanionExtensionStatus, CreateGatewayClientRequest, CreatePairingChallengeRequest,
        DecideCompanionApprovalRequest, GatewayAuditEvent, GatewayAuditOperation,
        GatewayAuditOutcome, GatewayClient, GatewayClientSurface, IssuedGatewayClient,
        LocalGatewayStatus, PairingChallenge, PendingCompanionApproval, UpdateGatewayClientRequest,
        UpdateGatewaySettingsRequest,
    },
    credentials, database,
    oauth::contracts::{
        ApprovedGrant, DecideOAuthAuthorizationRequest, OAuthAuthorizationDecision,
        OAuthDecisionOutcome, PendingOAuthAuthorization,
    },
    LocalGatewayState,
};

#[tauri::command]
pub(super) async fn get_status(app: AppHandle) -> Result<LocalGatewayStatus, String> {
    let pool = database::pool(&app).await?;
    let settings = database::load_settings(&pool).await?;
    let state = app.state::<LocalGatewayState>();
    let runtime = state.runtime.lock().await;
    Ok(runtime.status(&settings))
}

#[tauri::command]
pub(super) async fn update_settings(
    app: AppHandle,
    request: UpdateGatewaySettingsRequest,
) -> Result<LocalGatewayStatus, String> {
    let pool = database::pool(&app).await?;
    let settings = database::save_settings(&pool, &request).await?;
    let state = app.state::<LocalGatewayState>();
    let mut runtime = state.runtime.lock().await;
    Ok(runtime
        .reconcile(
            &app,
            pool,
            state.pairing.clone(),
            state.companion_approval.clone(),
            state.oauth_flow.clone(),
            &settings,
        )
        .await)
}

#[tauri::command]
pub(super) async fn list_clients(app: AppHandle) -> Result<Vec<GatewayClient>, String> {
    let pool = database::pool(&app).await?;
    credentials::list_clients(&pool).await
}

#[tauri::command]
pub(super) async fn create_client(
    app: AppHandle,
    request: CreateGatewayClientRequest,
) -> Result<IssuedGatewayClient, String> {
    let pool = database::pool(&app).await?;
    credentials::create_client(&pool, request).await
}

#[tauri::command]
pub(super) async fn update_client(
    app: AppHandle,
    request: UpdateGatewayClientRequest,
) -> Result<GatewayClient, String> {
    let pool = database::pool(&app).await?;
    let client_id = request.client_id.clone();
    let updated = credentials::update_client(&pool, request).await?;
    let state = app.state::<LocalGatewayState>();
    let runtime = state.runtime.lock().await;
    runtime.evict_mcp_client(&client_id);
    Ok(updated)
}

#[tauri::command]
pub(super) async fn rotate_client_token(
    app: AppHandle,
    client_id: String,
) -> Result<IssuedGatewayClient, String> {
    let pool = database::pool(&app).await?;
    let issued = credentials::rotate_token(&pool, &client_id).await?;
    let state = app.state::<LocalGatewayState>();
    let runtime = state.runtime.lock().await;
    runtime.evict_mcp_client(&client_id);
    Ok(issued)
}

#[tauri::command]
pub(super) async fn revoke_client(app: AppHandle, client_id: String) -> Result<(), String> {
    let pool = database::pool(&app).await?;
    credentials::delete_client(&pool, &client_id).await?;
    let state = app.state::<LocalGatewayState>();
    let runtime = state.runtime.lock().await;
    runtime.evict_mcp_client(&client_id);
    Ok(())
}

#[tauri::command]
pub(super) fn create_pairing_challenge(
    app: AppHandle,
    request: CreatePairingChallengeRequest,
) -> Result<PairingChallenge, String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let state = app.state::<LocalGatewayState>();
    state.pairing.create(request, now)
}

#[tauri::command]
pub(super) fn get_pairing_challenge(app: AppHandle) -> Result<Option<PairingChallenge>, String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let state = app.state::<LocalGatewayState>();
    Ok(state.pairing.current(now))
}

#[tauri::command]
pub(super) fn cancel_pairing_challenge(app: AppHandle) -> Result<(), String> {
    let state = app.state::<LocalGatewayState>();
    state.pairing.cancel();
    Ok(())
}

#[tauri::command]
pub(super) async fn list_audit_events(
    app: AppHandle,
    limit: Option<u32>,
) -> Result<Vec<GatewayAuditEvent>, String> {
    let pool = database::pool(&app).await?;
    audit::list_audit_log(&pool, limit.unwrap_or(50)).await
}

#[tauri::command]
pub(super) async fn clear_audit_log(app: AppHandle) -> Result<(), String> {
    let pool = database::pool(&app).await?;
    audit::clear_audit_log(&pool).await
}

#[tauri::command]
pub(super) fn get_pending_oauth_authorization(
    app: AppHandle,
) -> Result<Option<PendingOAuthAuthorization>, String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let state = app.state::<LocalGatewayState>();
    Ok(state.oauth_flow.current_pending(now))
}

#[tauri::command]
pub(super) async fn decide_oauth_authorization(
    app: AppHandle,
    request: DecideOAuthAuthorizationRequest,
) -> Result<Option<PendingOAuthAuthorization>, String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let state = app.state::<LocalGatewayState>();
    let (info, outcome, summary) = apply_oauth_decision(&state, request, now)?;
    let pool = database::pool(&app).await?;
    audit::record_audit(
        &pool,
        Some(&app),
        AuditEvent {
            client_id: info.client_id.as_deref(),
            client_name: &info.client_name,
            surface: GatewayClientSurface::ExternalMcp,
            operation: GatewayAuditOperation::OAuthAuthorize,
            space_id: None,
            outcome,
            summary: Some(summary),
        },
    )
    .await;
    Ok(info.next_pending)
}

#[tauri::command]
pub(super) fn get_pending_companion_approval(
    app: AppHandle,
) -> Result<Option<PendingCompanionApproval>, String> {
    let now_ms = crate::foundation::clock::unix_time_millis()?;
    let state = app.state::<LocalGatewayState>();
    Ok(state.companion_approval.current(now_ms))
}

#[tauri::command]
pub(super) async fn decide_companion_approval(
    app: AppHandle,
    request: DecideCompanionApprovalRequest,
) -> Result<Option<PendingCompanionApproval>, String> {
    let now_ms = crate::foundation::clock::unix_time_millis()?;
    let state = app.state::<LocalGatewayState>();
    let pool = database::pool(&app).await?;
    bridge::companion_pair::decide_companion_approval(
        &app,
        &pool,
        &state.companion_approval,
        request,
        now_ms,
    )
    .await
}

#[tauri::command]
pub(super) async fn get_companion_extension_status(
    app: AppHandle,
) -> Result<CompanionExtensionStatus, String> {
    crate::foundation::blocking::run(move || companion_extension::sync_bundled_extension(&app))
        .await
}

#[tauri::command]
pub(super) async fn open_companion_extension_dir(
    app: AppHandle,
) -> Result<CompanionExtensionStatus, String> {
    crate::foundation::blocking::run(move || companion_extension::open_install_dir(&app)).await
}

fn apply_oauth_decision(
    state: &LocalGatewayState,
    request: DecideOAuthAuthorizationRequest,
    now: i64,
) -> Result<(OAuthDecisionOutcome, GatewayAuditOutcome, &'static str), String> {
    match request.decision {
        OAuthAuthorizationDecision::Approve {
            name,
            access_level,
            allowed_space_ids,
        } => {
            let grant = ApprovedGrant {
                name: credentials::validate_client_name(&name)?,
                access_level,
                allowed_space_ids: credentials::sanitize_space_ids(allowed_space_ids)?,
            };
            let info = state.oauth_flow.approve(&request.request_id, grant, now)?;
            Ok((info, GatewayAuditOutcome::Ok, access_level.as_str()))
        }
        OAuthAuthorizationDecision::Deny => {
            let info = state.oauth_flow.deny(&request.request_id, now)?;
            Ok((info, GatewayAuditOutcome::Denied, "user-denied"))
        }
    }
}
