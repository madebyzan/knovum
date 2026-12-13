use base64::Engine;
use ring::rand::{SecureRandom, SystemRandom};
use sha2::{Digest, Sha256};
use sqlx::{Row, SqlitePool};
use uuid::Uuid;

use super::contracts::{
    CreateGatewayClientRequest, GatewayAccessLevel, GatewayClient, GatewayClientAuthMethod,
    GatewayClientSurface, IssuedGatewayClient, UpdateGatewayClientRequest, MAX_CLIENT_NAME_LENGTH,
};

pub(super) const TOKEN_PREFIX: &str = "knv_gw_";
const LAST_USED_THROTTLE_MS: i64 = 60_000;

pub(super) async fn list_clients(pool: &SqlitePool) -> Result<Vec<GatewayClient>, String> {
    let rows = sqlx::query(
        "SELECT id, name, surface, auth_method, access_level, allowed_space_ids, token_prefix, enabled, \
         created_at, updated_at, last_used_at \
         FROM gateway_clients ORDER BY created_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(|error| error.to_string())?;
    rows.into_iter().map(decode_client).collect()
}

pub(super) async fn create_client(
    pool: &SqlitePool,
    request: CreateGatewayClientRequest,
) -> Result<IssuedGatewayClient, String> {
    let name = validate_client_name(&request.name)?;
    let allowed_space_ids = sanitize_space_ids(request.allowed_space_ids)?;
    let (token, prefix, hash) = mint_prefixed_token(TOKEN_PREFIX)?;
    let now = crate::foundation::clock::unix_time_millis()?;
    let id = Uuid::new_v4().to_string();
    let encoded_spaces = allowed_space_ids
        .as_ref()
        .map(serde_json::to_string)
        .transpose()
        .map_err(|error| error.to_string())?;
    sqlx::query(
        "INSERT INTO gateway_clients(id, name, surface, auth_method, access_level, allowed_space_ids, \
         token_prefix, token_hash, enabled, created_at, updated_at, last_used_at) \
         VALUES($1, $2, $3, 'static_token', $4, $5, $6, $7, 1, $8, $8, NULL)",
    )
    .bind(&id)
    .bind(&name)
    .bind(request.surface.as_str())
    .bind(request.access_level.as_str())
    .bind(encoded_spaces)
    .bind(&prefix)
    .bind(&hash)
    .bind(now)
    .execute(pool)
    .await
    .map_err(|error| error.to_string())?;
    Ok(IssuedGatewayClient {
        client: GatewayClient {
            id,
            name,
            surface: request.surface,
            auth_method: GatewayClientAuthMethod::StaticToken,
            access_level: request.access_level,
            allowed_space_ids,
            token_prefix: prefix,
            enabled: true,
            created_at: now,
            updated_at: now,
            last_used_at: None,
        },
        token,
    })
}

pub(super) async fn update_client(
    pool: &SqlitePool,
    request: UpdateGatewayClientRequest,
) -> Result<GatewayClient, String> {
    let name = validate_client_name(&request.name)?;
    let allowed_space_ids = sanitize_space_ids(request.allowed_space_ids)?;
    let encoded_spaces = allowed_space_ids
        .as_ref()
        .map(serde_json::to_string)
        .transpose()
        .map_err(|error| error.to_string())?;
    let now = crate::foundation::clock::unix_time_millis()?;
    let mut tx = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|error| error.to_string())?;
    let result = sqlx::query(
        "UPDATE gateway_clients SET name=$1, access_level=$2, allowed_space_ids=$3, enabled=$4, updated_at=$5 \
         WHERE id=$6",
    )
    .bind(&name)
    .bind(request.access_level.as_str())
    .bind(encoded_spaces)
    .bind(if request.enabled { 1i64 } else { 0i64 })
    .bind(now)
    .bind(&request.client_id)
    .execute(&mut *tx)
    .await
    .map_err(|error| error.to_string())?;
    if result.rows_affected() != 1 {
        return Err("gateway-client-not-found".into());
    }
    if !request.enabled {
        // Permanently revoke OAuth token families on disable so re-enabling never resurrects old tokens.
        sqlx::query(
            "UPDATE gateway_oauth_tokens SET revoked_at=COALESCE(revoked_at, $1) \
             WHERE gateway_client_id=$2",
        )
        .bind(now)
        .bind(&request.client_id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    }
    tx.commit().await.map_err(|error| error.to_string())?;
    load_client(pool, &request.client_id).await
}

pub(super) async fn rotate_token(
    pool: &SqlitePool,
    client_id: &str,
) -> Result<IssuedGatewayClient, String> {
    let existing = load_client(pool, client_id).await?;
    if existing.auth_method != GatewayClientAuthMethod::StaticToken {
        return Err("gateway-oauth-client-cannot-rotate-static-token".into());
    }
    let (token, prefix, hash) = mint_prefixed_token(TOKEN_PREFIX)?;
    let now = crate::foundation::clock::unix_time_millis()?;
    let result = sqlx::query(
        "UPDATE gateway_clients SET token_prefix=$1, token_hash=$2, updated_at=$3 \
         WHERE id=$4 AND auth_method='static_token'",
    )
    .bind(&prefix)
    .bind(&hash)
    .bind(now)
    .bind(client_id)
    .execute(pool)
    .await
    .map_err(|error| error.to_string())?;
    if result.rows_affected() != 1 {
        return Err("gateway-client-not-found".into());
    }
    Ok(IssuedGatewayClient {
        client: load_client(pool, client_id).await?,
        token,
    })
}

pub(super) async fn delete_client(pool: &SqlitePool, client_id: &str) -> Result<(), String> {
    let result = sqlx::query("DELETE FROM gateway_clients WHERE id=$1")
        .bind(client_id)
        .execute(pool)
        .await
        .map_err(|error| error.to_string())?;
    if result.rows_affected() != 1 {
        return Err("gateway-client-not-found".into());
    }
    Ok(())
}

pub(super) async fn authenticate_token(
    pool: &SqlitePool,
    presented_token: &str,
    expected_surface: GatewayClientSurface,
) -> Result<GatewayClient, String> {
    if !presented_token.starts_with(TOKEN_PREFIX) {
        return Err("gateway-token-invalid".into());
    }
    let hash = hash_token(presented_token);
    let row = sqlx::query(
        "SELECT id, name, surface, auth_method, access_level, allowed_space_ids, token_prefix, enabled, \
         created_at, updated_at, last_used_at \
         FROM gateway_clients WHERE token_hash=$1 AND auth_method='static_token'",
    )
    .bind(&hash)
    .fetch_optional(pool)
    .await
    .map_err(|error| error.to_string())?
    .ok_or_else(|| "gateway-token-invalid".to_owned())?;
    let client = decode_client(row)?;
    if !client.enabled {
        return Err("gateway-client-disabled".into());
    }
    if client.surface != expected_surface {
        return Err("gateway-client-surface-mismatch".into());
    }
    Ok(client)
}

pub(super) async fn touch_last_used(
    pool: &SqlitePool,
    client_id: &str,
    previous_last_used_at: Option<i64>,
) {
    let Ok(now) = crate::foundation::clock::unix_time_millis() else {
        return;
    };
    if previous_last_used_at.is_some_and(|prev| now.saturating_sub(prev) < LAST_USED_THROTTLE_MS) {
        return;
    }
    if let Err(error) = sqlx::query("UPDATE gateway_clients SET last_used_at=$1 WHERE id=$2")
        .bind(now)
        .bind(client_id)
        .execute(pool)
        .await
    {
        log::warn!("local_gateway failed to update last_used_at for {client_id}: {error}");
    }
}

pub(super) fn validate_client_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.encode_utf16().count() > MAX_CLIENT_NAME_LENGTH {
        return Err("gateway-client-name-invalid".into());
    }
    Ok(trimmed.to_owned())
}

pub(super) fn sanitize_space_ids(raw: Option<Vec<String>>) -> Result<Option<Vec<String>>, String> {
    let Some(ids) = raw else {
        return Ok(None);
    };
    if ids.is_empty() {
        return Err("gateway-space-scope-cannot-be-empty".into());
    }
    if ids.len() > 100 {
        return Err("gateway-space-scope-limit-exceeded".into());
    }
    let mut cleaned = Vec::new();
    for id in ids {
        let trimmed = id.trim();
        if !trimmed.is_empty() && !cleaned.iter().any(|existing: &String| existing == trimmed) {
            cleaned.push(trimmed.to_owned());
        }
    }
    if cleaned.is_empty() {
        return Err("gateway-space-scope-cannot-be-empty".into());
    }
    Ok(Some(cleaned))
}

pub(super) async fn load_client_by_oauth_id(
    pool: &SqlitePool,
    oauth_client_id: &str,
) -> Result<Option<GatewayClient>, String> {
    let row = sqlx::query(
        "SELECT id, name, surface, auth_method, access_level, allowed_space_ids, token_prefix, enabled, \
         created_at, updated_at, last_used_at FROM gateway_clients WHERE oauth_client_id=$1",
    )
    .bind(oauth_client_id)
    .fetch_optional(pool)
    .await
    .map_err(|error| error.to_string())?;
    row.map(decode_client).transpose()
}

async fn load_client(pool: &SqlitePool, client_id: &str) -> Result<GatewayClient, String> {
    let row = sqlx::query(
        "SELECT id, name, surface, auth_method, access_level, allowed_space_ids, token_prefix, enabled, \
         created_at, updated_at, last_used_at FROM gateway_clients WHERE id=$1",
    )
    .bind(client_id)
    .fetch_optional(pool)
    .await
    .map_err(|error| error.to_string())?
    .ok_or_else(|| "gateway-client-not-found".to_owned())?;
    decode_client(row)
}

pub(super) fn decode_client(row: sqlx::sqlite::SqliteRow) -> Result<GatewayClient, String> {
    let surface_raw: String = row.try_get("surface").map_err(|error| error.to_string())?;
    let auth_method_raw: String = row
        .try_get("auth_method")
        .map_err(|error| error.to_string())?;
    let access_raw: String = row
        .try_get("access_level")
        .map_err(|error| error.to_string())?;
    let raw_spaces: Option<String> = row
        .try_get("allowed_space_ids")
        .map_err(|error| error.to_string())?;
    let allowed_space_ids = raw_spaces
        .as_deref()
        .map(serde_json::from_str::<Vec<String>>)
        .transpose()
        .map_err(|error| error.to_string())?;
    let enabled: i64 = row.try_get("enabled").map_err(|error| error.to_string())?;
    Ok(GatewayClient {
        id: row.try_get("id").map_err(|error| error.to_string())?,
        name: row.try_get("name").map_err(|error| error.to_string())?,
        surface: GatewayClientSurface::parse(&surface_raw)?,
        auth_method: GatewayClientAuthMethod::parse(&auth_method_raw)?,
        access_level: GatewayAccessLevel::parse(&access_raw)?,
        allowed_space_ids,
        token_prefix: row
            .try_get("token_prefix")
            .map_err(|error| error.to_string())?,
        enabled: enabled != 0,
        created_at: row
            .try_get("created_at")
            .map_err(|error| error.to_string())?,
        updated_at: row
            .try_get("updated_at")
            .map_err(|error| error.to_string())?,
        last_used_at: row
            .try_get("last_used_at")
            .map_err(|error| error.to_string())?,
    })
}

pub(super) fn mint_prefixed_token(prefix: &str) -> Result<(String, String, String), String> {
    let mut bytes = [0u8; 32];
    SystemRandom::new()
        .fill(&mut bytes)
        .map_err(|_| "gateway-random-unavailable".to_owned())?;
    let encoded = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes);
    let token = format!("{prefix}{encoded}");
    let display_prefix = token.chars().take(15).collect();
    let hash = hash_token(&token);
    Ok((token, display_prefix, hash))
}

pub(super) fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}
