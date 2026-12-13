use sqlx::{Sqlite, Transaction};
use uuid::Uuid;

use super::{
    super::credentials::mint_prefixed_token,
    tokens::{
        ACCESS_TOKEN_PREFIX, ACCESS_TOKEN_TTL_SECS, REFRESH_TOKEN_PREFIX, REFRESH_TOKEN_TTL_SECS,
    },
};

const ACCESS_ONLY_REFRESH_SENTINEL_PREFIX: &str = "access_only:";
const MAX_ACTIVE_ACCESS_ROWS_PER_FAMILY: i64 = 16;

pub(super) async fn insert_token_pair(
    tx: &mut Transaction<'_, Sqlite>,
    family_id: &str,
    gateway_client_id: &str,
    now: i64,
) -> Result<(String, String), String> {
    let (access_token, _, access_hash) = mint_prefixed_token(ACCESS_TOKEN_PREFIX)?;
    let (refresh_token, _, refresh_hash) = mint_prefixed_token(REFRESH_TOKEN_PREFIX)?;
    let token_id = Uuid::new_v4().to_string();
    insert_token_row(
        tx,
        &token_id,
        family_id,
        gateway_client_id,
        &access_hash,
        &refresh_hash,
        now + REFRESH_TOKEN_TTL_SECS * 1_000,
        now,
    )
    .await?;
    Ok((access_token, refresh_token))
}

pub(super) async fn insert_refreshed_access_token(
    tx: &mut Transaction<'_, Sqlite>,
    family_id: &str,
    gateway_client_id: &str,
    now: i64,
) -> Result<String, String> {
    let (access_token, _, access_hash) = mint_prefixed_token(ACCESS_TOKEN_PREFIX)?;
    let token_id = Uuid::new_v4().to_string();
    let sentinel = format!("{ACCESS_ONLY_REFRESH_SENTINEL_PREFIX}{token_id}");
    insert_token_row(
        tx,
        &token_id,
        family_id,
        gateway_client_id,
        &access_hash,
        &sentinel,
        now + ACCESS_TOKEN_TTL_SECS * 1_000,
        now,
    )
    .await?;
    Ok(access_token)
}

#[allow(clippy::too_many_arguments)]
async fn insert_token_row(
    tx: &mut Transaction<'_, Sqlite>,
    token_id: &str,
    family_id: &str,
    gateway_client_id: &str,
    access_hash: &str,
    refresh_hash: &str,
    refresh_expires_at: i64,
    now: i64,
) -> Result<(), String> {
    sqlx::query(
        "INSERT INTO gateway_oauth_tokens(id, family_id, gateway_client_id, access_token_hash, \
         access_expires_at, refresh_token_hash, refresh_expires_at, rotated_at, revoked_at, \
         created_at) VALUES($1, $2, $3, $4, $5, $6, $7, NULL, NULL, $8)",
    )
    .bind(token_id)
    .bind(family_id)
    .bind(gateway_client_id)
    .bind(access_hash)
    .bind(now + ACCESS_TOKEN_TTL_SECS * 1_000)
    .bind(refresh_hash)
    .bind(refresh_expires_at)
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(|error| error.to_string())?;
    Ok(())
}

pub(super) async fn prune_family_access_rows(
    tx: &mut Transaction<'_, Sqlite>,
    family_id: &str,
) -> Result<(), String> {
    let prefix_len = ACCESS_ONLY_REFRESH_SENTINEL_PREFIX.len() as i64;
    sqlx::query(
        "DELETE FROM gateway_oauth_tokens \
         WHERE id IN ( \
           SELECT id FROM gateway_oauth_tokens \
           WHERE family_id=$1 AND substr(refresh_token_hash, 1, $2)=$3 \
           ORDER BY created_at DESC LIMIT -1 OFFSET $4 \
         )",
    )
    .bind(family_id)
    .bind(prefix_len)
    .bind(ACCESS_ONLY_REFRESH_SENTINEL_PREFIX)
    .bind(MAX_ACTIVE_ACCESS_ROWS_PER_FAMILY)
    .execute(&mut **tx)
    .await
    .map_err(|error| error.to_string())?;
    Ok(())
}

pub(super) async fn revoke_family(
    tx: &mut Transaction<'_, Sqlite>,
    family_id: &str,
    now: i64,
) -> Result<u64, String> {
    let result = sqlx::query(
        "UPDATE gateway_oauth_tokens SET revoked_at=$1 WHERE family_id=$2 AND revoked_at IS NULL",
    )
    .bind(now)
    .bind(family_id)
    .execute(&mut **tx)
    .await
    .map_err(|error| error.to_string())?;
    Ok(result.rows_affected())
}

pub(super) async fn prune_expired_tokens(
    tx: &mut Transaction<'_, Sqlite>,
    now: i64,
) -> Result<(), String> {
    sqlx::query(
        "DELETE FROM gateway_oauth_tokens WHERE refresh_expires_at < $1 AND access_expires_at < $1",
    )
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(|error| error.to_string())?;
    Ok(())
}
