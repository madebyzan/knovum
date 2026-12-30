use std::sync::Arc;

use axum::{
    body::Body,
    extract::State,
    http::{Request, StatusCode},
    response::Response,
};
use base64::Engine;
use ring::rand::{SecureRandom, SystemRandom};
use serde::Deserialize;
use serde_json::json;
use sqlx::{Row, Sqlite, SqlitePool, Transaction};

use super::{
    super::{credentials, http_state::GatewayHttpState},
    protocol::{
        json_no_store, oauth_error, rate_limited_response, status_response,
        validate_loopback_redirect_uri, verify_deny_origin_envelope, MAX_OAUTH_BODY_BYTES,
    },
};
use crate::foundation::local_http::read_bounded_body;

const CLIENT_ID_PREFIX: &str = "knv_oc_";
const STALE_REGISTRATION_TTL_MS: i64 = 24 * 3_600 * 1_000;
const MAX_UNLINKED_REGISTRATIONS: i64 = 128;
const MAX_REDIRECT_URIS: usize = 8;

/// RFC 7591 client registration payload. Intentionally ignores unknown optional metadata fields
/// (e.g. `application_type`, `scope`, `client_uri`, `software_id`) sent by real MCP clients.
#[derive(Deserialize)]
struct RegisterClientPayload {
    #[serde(default)]
    client_name: Option<String>,
    redirect_uris: Vec<String>,
    #[serde(default)]
    token_endpoint_auth_method: Option<String>,
    #[serde(default)]
    grant_types: Option<Vec<String>>,
    #[serde(default)]
    response_types: Option<Vec<String>>,
}

#[derive(Clone, Debug)]
pub(super) struct RegisteredOAuthClient {
    pub(super) oauth_client_id: String,
    pub(super) client_name: String,
    pub(super) redirect_uris: Vec<String>,
    pub(super) created_at: i64,
}

pub(super) async fn register_client_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    if let Err(status) = verify_deny_origin_envelope(&state, &request) {
        return status_response(status);
    }
    if let Err(retry_after) = state.oauth_register_limiter.check("oauth_register") {
        return rate_limited_response(retry_after);
    }
    let bytes = match read_bounded_body(request, MAX_OAUTH_BODY_BYTES).await {
        Ok(bytes) => bytes,
        Err(status) => return oauth_error(status, "invalid_request", "Invalid request body"),
    };
    let payload: RegisterClientPayload = match serde_json::from_slice(&bytes) {
        Ok(payload) => payload,
        Err(_) => {
            return oauth_error(
                StatusCode::BAD_REQUEST,
                "invalid_client_metadata",
                "Malformed client registration JSON",
            );
        }
    };
    let (client_name, validated_uris) = match validate_registration_payload(&payload) {
        Ok(validated) => validated,
        Err((code, msg)) => return oauth_error(StatusCode::BAD_REQUEST, code, msg),
    };
    let Ok(now) = crate::foundation::clock::unix_time_millis() else {
        return oauth_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "server_error",
            "System clock unavailable",
        );
    };
    let registered = match insert_registration(&state.pool, client_name, validated_uris, now).await
    {
        Ok(client) => client,
        Err(_) => {
            return oauth_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "server_error",
                "Failed to register client",
            );
        }
    };
    json_no_store(
        StatusCode::CREATED,
        json!({
            "client_id": registered.oauth_client_id,
            "client_name": registered.client_name,
            "redirect_uris": registered.redirect_uris,
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
            "client_id_issued_at": registered.created_at / 1_000,
        }),
    )
}

pub(super) async fn load_registration(
    pool: &SqlitePool,
    oauth_client_id: &str,
) -> Result<Option<RegisteredOAuthClient>, String> {
    let row = sqlx::query(
        "SELECT oauth_client_id, client_name, redirect_uris, created_at \
         FROM gateway_oauth_registrations WHERE oauth_client_id=$1",
    )
    .bind(oauth_client_id)
    .fetch_optional(pool)
    .await
    .map_err(|error| error.to_string())?;
    let Some(row) = row else {
        return Ok(None);
    };
    let raw_uris: String = row
        .try_get("redirect_uris")
        .map_err(|error| error.to_string())?;
    let redirect_uris: Vec<String> =
        serde_json::from_str(&raw_uris).map_err(|error| error.to_string())?;
    Ok(Some(RegisteredOAuthClient {
        oauth_client_id: row
            .try_get("oauth_client_id")
            .map_err(|error| error.to_string())?,
        client_name: row
            .try_get("client_name")
            .map_err(|error| error.to_string())?,
        redirect_uris,
        created_at: row
            .try_get("created_at")
            .map_err(|error| error.to_string())?,
    }))
}

fn validate_registration_payload(
    payload: &RegisterClientPayload,
) -> Result<(String, Vec<String>), (&'static str, &'static str)> {
    if let Some(method) = payload.token_endpoint_auth_method.as_deref() {
        if method != "none" {
            return Err((
                "invalid_client_metadata",
                "Only public clients (token_endpoint_auth_method=none) are supported",
            ));
        }
    }
    if let Some(grants) = payload.grant_types.as_deref() {
        let valid = !grants.is_empty()
            && grants
                .iter()
                .all(|g| matches!(g.as_str(), "authorization_code" | "refresh_token"));
        if !valid {
            return Err(("invalid_client_metadata", "Unsupported grant_types"));
        }
    }
    if let Some(responses) = payload.response_types.as_deref() {
        if responses != ["code"] {
            return Err((
                "invalid_client_metadata",
                "Only response_types=[\"code\"] is supported",
            ));
        }
    }
    if payload.redirect_uris.is_empty() || payload.redirect_uris.len() > MAX_REDIRECT_URIS {
        return Err((
            "invalid_redirect_uri",
            "Between 1 and 8 loopback redirect_uris are required",
        ));
    }
    let mut validated_uris = Vec::with_capacity(payload.redirect_uris.len());
    for raw in &payload.redirect_uris {
        match validate_loopback_redirect_uri(raw) {
            Ok(uri) => validated_uris.push(uri),
            Err(_) => {
                return Err((
                    "invalid_redirect_uri",
                    "redirect_uris must be http loopback URLs without userinfo or fragment",
                ));
            }
        }
    }
    let client_name = match payload.client_name.as_deref().map(str::trim) {
        None | Some("") => "MCP Client".to_owned(),
        Some(raw) => credentials::validate_client_name(raw).map_err(|_| {
            (
                "invalid_client_metadata",
                "client_name exceeds maximum length",
            )
        })?,
    };
    Ok((client_name, validated_uris))
}

async fn insert_registration(
    pool: &SqlitePool,
    client_name: String,
    redirect_uris: Vec<String>,
    now: i64,
) -> Result<RegisteredOAuthClient, String> {
    let oauth_client_id = mint_oauth_client_id()?;
    let encoded_uris = serde_json::to_string(&redirect_uris).map_err(|error| error.to_string())?;
    let mut tx = knovum_sqlite::begin_write(pool)
        .await
        .map_err(|error| error.to_string())?;
    sqlx::query(
        "INSERT INTO gateway_oauth_registrations(oauth_client_id, client_name, redirect_uris, \
         created_at, last_used_at) VALUES($1, $2, $3, $4, $4)",
    )
    .bind(&oauth_client_id)
    .bind(&client_name)
    .bind(&encoded_uris)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(|error| error.to_string())?;
    prune_unlinked_registrations(&mut tx, now).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(RegisteredOAuthClient {
        oauth_client_id,
        client_name,
        redirect_uris,
        created_at: now,
    })
}

async fn prune_unlinked_registrations(
    tx: &mut Transaction<'_, Sqlite>,
    now: i64,
) -> Result<(), String> {
    let cutoff = now.saturating_sub(STALE_REGISTRATION_TTL_MS);
    sqlx::query(
        "DELETE FROM gateway_oauth_registrations \
         WHERE last_used_at < $1 \
         AND oauth_client_id NOT IN ( \
           SELECT oauth_client_id FROM gateway_clients WHERE oauth_client_id IS NOT NULL \
         )",
    )
    .bind(cutoff)
    .execute(&mut **tx)
    .await
    .map_err(|error| error.to_string())?;
    sqlx::query(
        "DELETE FROM gateway_oauth_registrations \
         WHERE oauth_client_id IN ( \
           SELECT oauth_client_id FROM gateway_oauth_registrations \
           WHERE oauth_client_id NOT IN ( \
             SELECT oauth_client_id FROM gateway_clients WHERE oauth_client_id IS NOT NULL \
           ) \
           ORDER BY last_used_at DESC LIMIT -1 OFFSET $1 \
         )",
    )
    .bind(MAX_UNLINKED_REGISTRATIONS)
    .execute(&mut **tx)
    .await
    .map_err(|error| error.to_string())?;
    Ok(())
}

fn mint_oauth_client_id() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    SystemRandom::new()
        .fill(&mut bytes)
        .map_err(|_| "gateway-random-unavailable".to_owned())?;
    let encoded = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes);
    Ok(format!("{CLIENT_ID_PREFIX}{encoded}"))
}
