use sqlx::{types::Json, SqlitePool};

use super::scope::ClientScope;

pub(super) const DEFAULT_PORT: u16 = 47_821;
const ABANDONED_CLIENT_MS: i64 = 24 * 60 * 60 * 1_000;
const LAST_USE_RESOLUTION_MS: i64 = 60 * 1_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Settings {
    pub(super) enabled: bool,
    pub(super) port: u16,
}

#[derive(Clone, Debug)]
pub(super) struct Client {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) redirect_uris: Vec<String>,
}

#[derive(Clone, Debug, sqlx::FromRow)]
pub(super) struct Authorization {
    pub(super) id: String,
    pub(super) client_name: String,
    pub(super) space_id: String,
    pub(super) can_write: bool,
    pub(super) resource: String,
    pub(super) run_id: String,
    pub(super) created_at: i64,
    pub(super) last_used_at: i64,
}

impl Authorization {
    pub(super) fn scope(&self) -> ClientScope {
        ClientScope::from_write(self.can_write)
    }
}

pub(super) struct NewAuthorization<'a> {
    pub(super) id: &'a str,
    pub(super) client_id: &'a str,
    pub(super) space_id: &'a str,
    pub(super) scope: ClientScope,
    pub(super) resource: &'a str,
    pub(super) run_id: &'a str,
}

pub(super) struct IssuedTokens<'a> {
    pub(super) authorization_id: &'a str,
    pub(super) grant_id: &'a str,
    pub(super) access_hash: &'a str,
    pub(super) access_expires_at: i64,
    pub(super) refresh_hash: &'a str,
    pub(super) refresh_expires_at: i64,
}

#[derive(Clone, Debug)]
pub(super) struct AccessBinding {
    pub(super) authorization: Authorization,
    pub(super) grant_id: String,
}

fn sql_error(error: sqlx::Error) -> String {
    error.to_string()
}

macro_rules! select_authorizations {
    ($tail:literal) => {
        concat!(
            "SELECT a.id,c.name AS client_name,a.space_id,a.can_write,a.resource,a.run_id,",
            "a.created_at,a.last_used_at FROM mcp_client_authorizations a ",
            "JOIN mcp_clients c ON c.id=a.client_id ",
            $tail
        )
    };
}

pub(super) async fn load_settings(pool: &SqlitePool) -> Result<Settings, String> {
    let row: Option<(bool, i64)> =
        sqlx::query_as("SELECT enabled,port FROM mcp_client_access_settings WHERE id=1")
            .fetch_optional(pool)
            .await
            .map_err(sql_error)?;
    let Some((enabled, port)) = row else {
        return Ok(Settings {
            enabled: false,
            port: DEFAULT_PORT,
        });
    };
    let port = u16::try_from(port).map_err(|_| "mcp-client-port-invalid: stored port")?;
    Ok(Settings { enabled, port })
}

pub(super) async fn save_settings(pool: &SqlitePool, settings: Settings) -> Result<(), String> {
    sqlx::query(
        "INSERT INTO mcp_client_access_settings(id,enabled,port) VALUES(1,$1,$2) \
         ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,port=excluded.port",
    )
    .bind(settings.enabled)
    .bind(i64::from(settings.port))
    .execute(pool)
    .await
    .map_err(sql_error)?;
    Ok(())
}

/// Registration is open to any local process, so clients that never completed an authorization
/// are dropped once they are a day old.
pub(super) async fn insert_client(
    pool: &SqlitePool,
    client: &Client,
    now: i64,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(sql_error)?;
    sqlx::query(
        "DELETE FROM mcp_clients WHERE created_at<$1 \
         AND NOT EXISTS(SELECT 1 FROM mcp_client_authorizations a WHERE a.client_id=mcp_clients.id)",
    )
    .bind(now - ABANDONED_CLIENT_MS)
    .execute(&mut *tx)
    .await
    .map_err(sql_error)?;
    sqlx::query("INSERT INTO mcp_clients(id,name,redirect_uris,created_at) VALUES($1,$2,$3,$4)")
        .bind(&client.id)
        .bind(&client.name)
        .bind(Json(&client.redirect_uris))
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(sql_error)?;
    tx.commit().await.map_err(sql_error)
}

pub(super) async fn load_client(pool: &SqlitePool, id: &str) -> Result<Option<Client>, String> {
    let row: Option<(String, Json<Vec<String>>)> =
        sqlx::query_as("SELECT name,redirect_uris FROM mcp_clients WHERE id=$1")
            .bind(id)
            .fetch_optional(pool)
            .await
            .map_err(sql_error)?;
    Ok(row.map(|(name, redirect_uris)| Client {
        id: id.to_owned(),
        name,
        redirect_uris: redirect_uris.0,
    }))
}

pub(super) async fn insert_authorization(
    pool: &SqlitePool,
    authorization: &NewAuthorization<'_>,
    now: i64,
) -> Result<(), String> {
    sqlx::query(
        "INSERT INTO mcp_client_authorizations( \
           id,client_id,space_id,can_write,resource,run_id,created_at,last_used_at) \
         VALUES($1,$2,$3,$4,$5,$6,$7,$7)",
    )
    .bind(authorization.id)
    .bind(authorization.client_id)
    .bind(authorization.space_id)
    .bind(authorization.scope.can_write())
    .bind(authorization.resource)
    .bind(authorization.run_id)
    .bind(now)
    .execute(pool)
    .await
    .map_err(sql_error)?;
    Ok(())
}

pub(super) async fn insert_tokens(
    pool: &SqlitePool,
    tokens: &IssuedTokens<'_>,
    now: i64,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(sql_error)?;
    sqlx::query("DELETE FROM mcp_client_tokens WHERE authorization_id=$1 AND expires_at<=$2")
        .bind(tokens.authorization_id)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(sql_error)?;
    sqlx::query(
        "INSERT INTO mcp_client_tokens(token_hash,authorization_id,kind,grant_id,expires_at) \
         VALUES($1,$2,'access',$3,$4),($5,$2,'refresh',NULL,$6)",
    )
    .bind(tokens.access_hash)
    .bind(tokens.authorization_id)
    .bind(tokens.grant_id)
    .bind(tokens.access_expires_at)
    .bind(tokens.refresh_hash)
    .bind(tokens.refresh_expires_at)
    .execute(&mut *tx)
    .await
    .map_err(sql_error)?;
    tx.commit().await.map_err(sql_error)
}

pub(super) async fn find_access(
    pool: &SqlitePool,
    access_hash: &str,
    now: i64,
) -> Result<Option<AccessBinding>, String> {
    let grant_id: Option<(String, String)> = sqlx::query_as(
        "SELECT authorization_id,grant_id FROM mcp_client_tokens \
         WHERE token_hash=$1 AND kind='access' AND expires_at>$2",
    )
    .bind(access_hash)
    .bind(now)
    .fetch_optional(pool)
    .await
    .map_err(sql_error)?;
    let Some((authorization_id, grant_id)) = grant_id else {
        return Ok(None);
    };
    let authorization = load_authorization(pool, &authorization_id).await?;
    Ok(authorization.map(|authorization| AccessBinding {
        authorization,
        grant_id,
    }))
}

/// Rotation: a refresh token is spent the moment it is presented, whether or not the exchange
/// that follows succeeds.
pub(super) async fn take_refresh(
    pool: &SqlitePool,
    refresh_hash: &str,
    client_id: &str,
    now: i64,
) -> Result<Option<Authorization>, String> {
    let spent: Option<String> = sqlx::query_scalar(
        "DELETE FROM mcp_client_tokens WHERE token_hash=$1 AND kind='refresh' AND expires_at>$2 \
         AND authorization_id IN (SELECT id FROM mcp_client_authorizations WHERE client_id=$3) \
         RETURNING authorization_id",
    )
    .bind(refresh_hash)
    .bind(now)
    .bind(client_id)
    .fetch_optional(pool)
    .await
    .map_err(sql_error)?;
    match spent {
        Some(authorization_id) => load_authorization(pool, &authorization_id).await,
        None => Ok(None),
    }
}

async fn load_authorization(pool: &SqlitePool, id: &str) -> Result<Option<Authorization>, String> {
    sqlx::query_as(select_authorizations!("WHERE a.id=$1"))
        .bind(id)
        .fetch_optional(pool)
        .await
        .map_err(sql_error)
}

pub(super) async fn list_authorizations(pool: &SqlitePool) -> Result<Vec<Authorization>, String> {
    sqlx::query_as(select_authorizations!("ORDER BY a.last_used_at DESC"))
        .fetch_all(pool)
        .await
        .map_err(sql_error)
}

pub(super) async fn record_use(pool: &SqlitePool, id: &str, now: i64) -> Result<(), String> {
    sqlx::query(
        "UPDATE mcp_client_authorizations SET last_used_at=$1 WHERE id=$2 AND last_used_at<$3",
    )
    .bind(now)
    .bind(id)
    .bind(now - LAST_USE_RESOLUTION_MS)
    .execute(pool)
    .await
    .map_err(sql_error)?;
    Ok(())
}

pub(super) async fn delete_authorization(
    pool: &SqlitePool,
    id: &str,
) -> Result<Option<Authorization>, String> {
    let authorization = load_authorization(pool, id).await?;
    sqlx::query("DELETE FROM mcp_client_authorizations WHERE id=$1")
        .bind(id)
        .execute(pool)
        .await
        .map_err(sql_error)?;
    Ok(authorization)
}
