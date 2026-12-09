use sqlx::{Row, Sqlite, SqlitePool, Transaction};
use uuid::Uuid;

use super::{
    super::{
        contracts::{
            GatewayAccessLevel, GatewayClient, GatewayClientAuthMethod, GatewayClientSurface,
        },
        credentials::{decode_client, hash_token, mint_prefixed_token},
    },
    contracts::ConsumedAuthCode,
    protocol::access_level_to_scope,
};

pub(in crate::local_gateway) const ACCESS_TOKEN_PREFIX: &str = "knv_oa_";
pub(in crate::local_gateway) const REFRESH_TOKEN_PREFIX: &str = "knv_or_";

const ACCESS_TOKEN_TTL_SECS: i64 = 3_600;
const REFRESH_TOKEN_TTL_SECS: i64 = 30 * 24 * 3_600;

#[derive(Clone, Debug)]
pub(super) struct IssuedOAuthTokens {
    pub(super) gateway_client_id: String,
    pub(super) client_name: String,
    pub(super) access_token: String,
    pub(super) refresh_token: String,
    pub(super) expires_in: i64,
    pub(super) scope: &'static str,
}

#[derive(Debug)]
pub(super) enum OAuthRefreshError {
    InvalidGrant(&'static str),
    ReuseDetected {
        gateway_client_id: String,
        client_name: String,
    },
    Internal(String),
}

pub(super) async fn exchange_authorization_code(
    pool: &SqlitePool,
    code: ConsumedAuthCode,
    now: i64,
) -> Result<IssuedOAuthTokens, String> {
    let encoded_spaces = code
        .approved_allowed_space_ids
        .as_ref()
        .map(serde_json::to_string)
        .transpose()
        .map_err(|error| error.to_string())?;
    let mut tx = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|error| error.to_string())?;
    let existing_id: Option<String> = sqlx::query_scalar(
        "SELECT id FROM gateway_clients WHERE oauth_client_id=$1 AND auth_method='oauth'",
    )
    .bind(&code.oauth_client_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|error| error.to_string())?;

    let gateway_client_id = if let Some(id) = existing_id {
        sqlx::query(
            "UPDATE gateway_clients SET name=$1, access_level=$2, allowed_space_ids=$3, \
             enabled=1, updated_at=$4 WHERE id=$5",
        )
        .bind(&code.approved_name)
        .bind(code.approved_access_level.as_str())
        .bind(&encoded_spaces)
        .bind(now)
        .bind(&id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
        id
    } else {
        let id = Uuid::new_v4().to_string();
        let placeholder_hash = format!("oauth:{id}");
        sqlx::query(
            "INSERT INTO gateway_clients(id, name, surface, auth_method, oauth_client_id, \
             access_level, allowed_space_ids, token_prefix, token_hash, enabled, created_at, \
             updated_at, last_used_at) \
             VALUES($1, $2, 'external_mcp', 'oauth', $3, $4, $5, 'oauth', $6, 1, $7, $7, NULL)",
        )
        .bind(&id)
        .bind(&code.approved_name)
        .bind(&code.oauth_client_id)
        .bind(code.approved_access_level.as_str())
        .bind(&encoded_spaces)
        .bind(&placeholder_hash)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
        id
    };

    sqlx::query("UPDATE gateway_oauth_registrations SET last_used_at=$1 WHERE oauth_client_id=$2")
        .bind(now)
        .bind(&code.oauth_client_id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;

    let family_id = Uuid::new_v4().to_string();
    let (access_token, refresh_token) =
        insert_token_pair(&mut tx, &family_id, &gateway_client_id, now).await?;
    prune_expired_tokens(&mut tx, now).await?;
    tx.commit().await.map_err(|error| error.to_string())?;

    Ok(IssuedOAuthTokens {
        gateway_client_id,
        client_name: code.approved_name,
        access_token,
        refresh_token,
        expires_in: ACCESS_TOKEN_TTL_SECS,
        scope: access_level_to_scope(code.approved_access_level),
    })
}

pub(super) async fn rotate_refresh_token(
    pool: &SqlitePool,
    refresh_token: &str,
    presented_client_id: Option<&str>,
    now: i64,
) -> Result<IssuedOAuthTokens, OAuthRefreshError> {
    if !refresh_token.starts_with(REFRESH_TOKEN_PREFIX) {
        return Err(OAuthRefreshError::InvalidGrant("Invalid refresh token"));
    }
    let refresh_hash = hash_token(refresh_token);
    let mut tx = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|e| OAuthRefreshError::Internal(e.to_string()))?;
    let row = sqlx::query(
        "SELECT t.id AS token_id, t.family_id, t.gateway_client_id, t.refresh_expires_at, \
         t.rotated_at, t.revoked_at, c.name, c.access_level, c.enabled, c.oauth_client_id \
         FROM gateway_oauth_tokens t \
         JOIN gateway_clients c ON c.id = t.gateway_client_id \
         WHERE t.refresh_token_hash=$1 AND c.auth_method='oauth' AND c.surface='external_mcp'",
    )
    .bind(&refresh_hash)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| OAuthRefreshError::Internal(e.to_string()))?
    .ok_or(OAuthRefreshError::InvalidGrant("Invalid refresh token"))?;

    let map_err = |e: sqlx::Error| OAuthRefreshError::Internal(e.to_string());
    let token_id: String = row.try_get("token_id").map_err(map_err)?;
    let family_id: String = row.try_get("family_id").map_err(map_err)?;
    let gateway_client_id: String = row.try_get("gateway_client_id").map_err(map_err)?;
    let client_name: String = row.try_get("name").map_err(map_err)?;
    let refresh_expires_at: i64 = row.try_get("refresh_expires_at").map_err(map_err)?;
    let rotated_at: Option<i64> = row.try_get("rotated_at").map_err(map_err)?;
    let revoked_at: Option<i64> = row.try_get("revoked_at").map_err(map_err)?;
    let enabled: i64 = row.try_get("enabled").map_err(map_err)?;
    let stored_oauth_id: Option<String> = row.try_get("oauth_client_id").map_err(map_err)?;
    let access_raw: String = row.try_get("access_level").map_err(map_err)?;
    let access_level =
        GatewayAccessLevel::parse(&access_raw).map_err(OAuthRefreshError::Internal)?;

    if presented_client_id.is_some_and(|cid| stored_oauth_id.as_deref() != Some(cid)) {
        return Err(OAuthRefreshError::InvalidGrant("Client mismatch"));
    }
    if enabled == 0 || revoked_at.is_some() {
        return Err(OAuthRefreshError::InvalidGrant("Token has been revoked"));
    }
    if refresh_expires_at <= now {
        return Err(OAuthRefreshError::InvalidGrant("Refresh token expired"));
    }

    let updated = if rotated_at.is_some() {
        0
    } else {
        sqlx::query(
            "UPDATE gateway_oauth_tokens SET rotated_at=$1 \
             WHERE id=$2 AND rotated_at IS NULL AND revoked_at IS NULL",
        )
        .bind(now)
        .bind(&token_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| OAuthRefreshError::Internal(e.to_string()))?
        .rows_affected()
    };
    if updated != 1 {
        revoke_family(&mut tx, &family_id, now)
            .await
            .map_err(OAuthRefreshError::Internal)?;
        tx.commit()
            .await
            .map_err(|e| OAuthRefreshError::Internal(e.to_string()))?;
        return Err(OAuthRefreshError::ReuseDetected {
            gateway_client_id,
            client_name,
        });
    }

    let (access_token, refresh_token) =
        insert_token_pair(&mut tx, &family_id, &gateway_client_id, now)
            .await
            .map_err(OAuthRefreshError::Internal)?;
    prune_expired_tokens(&mut tx, now)
        .await
        .map_err(OAuthRefreshError::Internal)?;
    tx.commit()
        .await
        .map_err(|e| OAuthRefreshError::Internal(e.to_string()))?;

    Ok(IssuedOAuthTokens {
        gateway_client_id,
        client_name,
        access_token,
        refresh_token,
        expires_in: ACCESS_TOKEN_TTL_SECS,
        scope: access_level_to_scope(access_level),
    })
}

pub(super) async fn revoke_token(
    pool: &SqlitePool,
    presented_token: &str,
    presented_client_id: Option<&str>,
    now: i64,
) -> Result<Option<String>, String> {
    let sql = if presented_token.starts_with(ACCESS_TOKEN_PREFIX) {
        "SELECT t.family_id, t.gateway_client_id, c.oauth_client_id \
         FROM gateway_oauth_tokens t \
         JOIN gateway_clients c ON c.id = t.gateway_client_id \
         WHERE t.access_token_hash=$1"
    } else if presented_token.starts_with(REFRESH_TOKEN_PREFIX) {
        "SELECT t.family_id, t.gateway_client_id, c.oauth_client_id \
         FROM gateway_oauth_tokens t \
         JOIN gateway_clients c ON c.id = t.gateway_client_id \
         WHERE t.refresh_token_hash=$1"
    } else {
        return Ok(None);
    };
    let hash = hash_token(presented_token);
    let mut tx = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|error| error.to_string())?;
    let Some(row) = sqlx::query(sql)
        .bind(&hash)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|error| error.to_string())?
    else {
        return Ok(None);
    };
    let stored_oauth_id: Option<String> = row
        .try_get("oauth_client_id")
        .map_err(|error| error.to_string())?;
    if presented_client_id.is_some_and(|cid| stored_oauth_id.as_deref() != Some(cid)) {
        return Ok(None);
    }
    let family_id: String = row
        .try_get("family_id")
        .map_err(|error| error.to_string())?;
    let gateway_client_id: String = row
        .try_get("gateway_client_id")
        .map_err(|error| error.to_string())?;
    revoke_family(&mut tx, &family_id, now).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(Some(gateway_client_id))
}

pub(in crate::local_gateway) async fn authenticate_oauth_access_token(
    pool: &SqlitePool,
    presented_token: &str,
    now: i64,
) -> Result<GatewayClient, String> {
    if !presented_token.starts_with(ACCESS_TOKEN_PREFIX) {
        return Err("gateway-token-invalid".into());
    }
    let hash = hash_token(presented_token);
    let row = sqlx::query(
        "SELECT c.id, c.name, c.surface, c.auth_method, c.access_level, c.allowed_space_ids, \
         c.token_prefix, c.enabled, c.created_at, c.updated_at, c.last_used_at, \
         t.access_expires_at, t.revoked_at \
         FROM gateway_oauth_tokens t \
         JOIN gateway_clients c ON c.id = t.gateway_client_id \
         WHERE t.access_token_hash=$1",
    )
    .bind(&hash)
    .fetch_optional(pool)
    .await
    .map_err(|error| error.to_string())?
    .ok_or_else(|| "gateway-token-invalid".to_owned())?;

    let access_expires_at: i64 = row
        .try_get("access_expires_at")
        .map_err(|error| error.to_string())?;
    let revoked_at: Option<i64> = row
        .try_get("revoked_at")
        .map_err(|error| error.to_string())?;
    if revoked_at.is_some() {
        return Err("gateway-token-revoked".into());
    }
    if access_expires_at <= now {
        return Err("gateway-token-expired".into());
    }
    let client = decode_client(row)?;
    if !client.enabled {
        return Err("gateway-client-disabled".into());
    }
    if client.surface != GatewayClientSurface::ExternalMcp
        || client.auth_method != GatewayClientAuthMethod::OAuth
    {
        return Err("gateway-client-surface-mismatch".into());
    }
    Ok(client)
}

async fn insert_token_pair(
    tx: &mut Transaction<'_, Sqlite>,
    family_id: &str,
    gateway_client_id: &str,
    now: i64,
) -> Result<(String, String), String> {
    let (access_token, _, access_hash) = mint_prefixed_token(ACCESS_TOKEN_PREFIX)?;
    let (refresh_token, _, refresh_hash) = mint_prefixed_token(REFRESH_TOKEN_PREFIX)?;
    let token_id = Uuid::new_v4().to_string();
    sqlx::query(
        "INSERT INTO gateway_oauth_tokens(id, family_id, gateway_client_id, access_token_hash, \
         access_expires_at, refresh_token_hash, refresh_expires_at, rotated_at, revoked_at, \
         created_at) VALUES($1, $2, $3, $4, $5, $6, $7, NULL, NULL, $8)",
    )
    .bind(&token_id)
    .bind(family_id)
    .bind(gateway_client_id)
    .bind(&access_hash)
    .bind(now + ACCESS_TOKEN_TTL_SECS * 1_000)
    .bind(&refresh_hash)
    .bind(now + REFRESH_TOKEN_TTL_SECS * 1_000)
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(|error| error.to_string())?;
    Ok((access_token, refresh_token))
}

async fn revoke_family(
    tx: &mut Transaction<'_, Sqlite>,
    family_id: &str,
    now: i64,
) -> Result<(), String> {
    sqlx::query(
        "UPDATE gateway_oauth_tokens SET revoked_at=COALESCE(revoked_at, $1) WHERE family_id=$2",
    )
    .bind(now)
    .bind(family_id)
    .execute(&mut **tx)
    .await
    .map_err(|error| error.to_string())?;
    Ok(())
}

async fn prune_expired_tokens(tx: &mut Transaction<'_, Sqlite>, now: i64) -> Result<(), String> {
    sqlx::query(
        "DELETE FROM gateway_oauth_tokens WHERE refresh_expires_at < $1 AND access_expires_at < $1",
    )
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(|error| error.to_string())?;
    Ok(())
}
