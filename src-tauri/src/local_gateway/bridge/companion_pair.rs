use std::{sync::Arc, time::Duration};

use axum::{
    body::Body,
    extract::State,
    http::{Request, StatusCode},
    response::Response,
};
use serde::Deserialize;
use serde_json::json;
use sqlx::SqlitePool;
use tauri::{AppHandle, Manager};

use super::super::{
    audit::{self, AuditEvent},
    companion_approval::{
        CompanionApprovalOutcome, CompanionApprovalStore, COMPANION_APPROVAL_TTL_MS,
    },
    companion_extension::OFFICIAL_EXTENSION_ID,
    contracts::{
        CompanionApprovalDecision, CreateGatewayClientRequest, DecideCompanionApprovalRequest,
        GatewayAuditOperation, GatewayAuditOutcome, GatewayClientSurface, LocalGatewayChangeKind,
        PendingCompanionApproval,
    },
    credentials,
    http_state::{emit_gateway_change, GatewayHttpState},
    WindowFocusHook,
};
use super::http::{
    error_response, json_response, origin_rejected_response, parse_json_body,
    rate_limited_response, verify_bridge_envelope,
};

const DEFAULT_COMPANION_NAME: &str = "Chrome Companion";

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CompanionPairRequestBody {
    #[serde(default)]
    client_name: Option<String>,
}

struct PendingApprovalGuard {
    state: Arc<GatewayHttpState>,
    request_id: String,
    armed: bool,
}

impl PendingApprovalGuard {
    fn disarm(&mut self) {
        self.armed = false;
    }
}

impl Drop for PendingApprovalGuard {
    fn drop(&mut self) {
        if self.armed && self.state.companion_approval.cancel_if_matches(&self.request_id) {
            emit_gateway_change(
                self.state.app.as_ref(),
                LocalGatewayChangeKind::CompanionApprovalPending,
                None,
            );
        }
    }
}

fn official_extension_origin() -> String {
    format!("chrome-extension://{OFFICIAL_EXTENSION_ID}")
}

pub(super) async fn pair_request_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let cors = match verify_bridge_envelope(&state, &request) {
        Ok(cors) => cors,
        Err(status) => return origin_rejected_response(status),
    };
    let expected_origin = official_extension_origin();
    if cors.as_deref() != Some(expected_origin.as_str()) {
        return error_response(
            StatusCode::FORBIDDEN,
            "origin-not-official-extension",
            "One-click approval is restricted to the official Knovum browser extension",
            cors.as_deref(),
        );
    }
    if let Err(retry_after) = state.pair_limiter.check("pair-request") {
        return rate_limited_response(
            "pairing-rate-limited",
            "Too many connection attempts; try again shortly",
            retry_after,
            cors.as_deref(),
        );
    }
    let body: CompanionPairRequestBody = match parse_json_body(request, 4 * 1024).await {
        Ok(parsed) => parsed,
        Err((status, code, message)) => {
            return error_response(status, code, &message, cors.as_deref());
        }
    };
    let client_name = body
        .client_name
        .as_deref()
        .and_then(|raw| credentials::validate_client_name(raw).ok())
        .unwrap_or_else(|| DEFAULT_COMPANION_NAME.to_owned());
    let Ok(now_ms) = crate::foundation::clock::unix_time_millis() else {
        return error_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "clock-unavailable",
            "System clock unavailable",
            cors.as_deref(),
        );
    };

    let (pending, rx) = state.companion_approval.enqueue(
        client_name.clone(),
        OFFICIAL_EXTENSION_ID.to_owned(),
        now_ms,
    );
    let mut guard = PendingApprovalGuard {
        state: Arc::clone(&state),
        request_id: pending.request_id.clone(),
        armed: true,
    };

    if let Some(app) = state.app.as_ref() {
        if let Some(hook) = app.try_state::<WindowFocusHook>() {
            let _ = (hook.0)(app);
        }
    }
    emit_gateway_change(
        state.app.as_ref(),
        LocalGatewayChangeKind::CompanionApprovalPending,
        Some(client_name),
    );

    let wait = tokio::time::timeout(Duration::from_millis(COMPANION_APPROVAL_TTL_MS as u64), rx).await;
    match wait {
        Ok(Ok(CompanionApprovalOutcome::Approved(issued))) => {
            guard.disarm();
            json_response(StatusCode::CREATED, json!(issued), cors.as_deref())
        }
        Ok(Ok(CompanionApprovalOutcome::Denied)) | Ok(Err(_)) => {
            guard.disarm();
            error_response(
                StatusCode::FORBIDDEN,
                "companion-approval-denied",
                "Connection request was declined in Knovum",
                cors.as_deref(),
            )
        }
        Ok(Ok(CompanionApprovalOutcome::Superseded)) => {
            guard.disarm();
            error_response(
                StatusCode::CONFLICT,
                "companion-approval-superseded",
                "A newer connection request replaced this one",
                cors.as_deref(),
            )
        }
        Err(_) => error_response(
            StatusCode::REQUEST_TIMEOUT,
            "companion-approval-timeout",
            "Connection request timed out in Knovum",
            cors.as_deref(),
        ),
    }
}

pub(crate) async fn decide_companion_approval(
    app: &AppHandle,
    pool: &SqlitePool,
    store: &CompanionApprovalStore,
    request: DecideCompanionApprovalRequest,
    now_ms: i64,
) -> Result<Option<PendingCompanionApproval>, String> {
    match request.decision {
        CompanionApprovalDecision::Approve {
            name,
            access_level,
            allowed_space_ids,
        } => {
            let issued = credentials::create_client(
                pool,
                CreateGatewayClientRequest {
                    name,
                    surface: GatewayClientSurface::LocalBridge,
                    access_level,
                    allowed_space_ids,
                },
            )
            .await?;
            if let Err(err) = store.approve(&request.request_id, issued.clone(), now_ms) {
                let _ = credentials::delete_client(pool, &issued.client.id).await;
                return Err(err);
            }
            emit_gateway_change(
                Some(app),
                LocalGatewayChangeKind::Clients,
                Some(issued.client.name.clone()),
            );
            emit_gateway_change(
                Some(app),
                LocalGatewayChangeKind::CompanionApprovalPending,
                None,
            );
            audit::record_audit(
                pool,
                Some(app),
                AuditEvent {
                    client_id: Some(&issued.client.id),
                    client_name: &issued.client.name,
                    surface: GatewayClientSurface::LocalBridge,
                    operation: GatewayAuditOperation::PairExchange,
                    space_id: None,
                    outcome: GatewayAuditOutcome::Ok,
                    summary: Some("companion-auto-approval"),
                },
            )
            .await;
        }
        CompanionApprovalDecision::Deny => {
            let client_name = store.deny(&request.request_id, now_ms)?;
            emit_gateway_change(
                Some(app),
                LocalGatewayChangeKind::CompanionApprovalPending,
                None,
            );
            audit::record_audit(
                pool,
                Some(app),
                AuditEvent {
                    client_id: None,
                    client_name: &client_name,
                    surface: GatewayClientSurface::LocalBridge,
                    operation: GatewayAuditOperation::PairExchange,
                    space_id: None,
                    outcome: GatewayAuditOutcome::Denied,
                    summary: Some("user-denied"),
                },
            )
            .await;
        }
    }
    Ok(store.current(now_ms))
}
