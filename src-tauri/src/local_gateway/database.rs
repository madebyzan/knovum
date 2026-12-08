use sqlx::{Row, SqlitePool};
use tauri::{AppHandle, Manager};

use super::{
    contracts::{
        UpdateGatewaySettingsRequest, DEFAULT_GATEWAY_PORT, MAX_EXTENSION_IDS,
        MAX_EXTENSION_ID_LENGTH, MAX_GATEWAY_PORT, MIN_GATEWAY_PORT,
    },
    LocalGatewayState,
};

#[derive(Clone, Debug)]
pub(super) struct StoredGatewaySettings {
    pub(super) enabled: bool,
    pub(super) port: u16,
    pub(super) allowed_extension_ids: Vec<String>,
}

impl Default for StoredGatewaySettings {
    fn default() -> Self {
        Self {
            enabled: false,
            port: DEFAULT_GATEWAY_PORT,
            allowed_extension_ids: Vec::new(),
        }
    }
}

pub(super) async fn pool(app: &AppHandle) -> Result<SqlitePool, String> {
    let state = app.state::<LocalGatewayState>();
    state
        .database
        .get_or_try_init(|| async {
            let pool = crate::sqlite::connect_feature_database(app, "local_gateway.db").await?;
            sqlx::migrate!("src/local_gateway/migrations")
                .run(&pool)
                .await
                .map_err(|error| {
                    format!(
                        "local-gateway-database-migration-failed: {error}; local_gateway.db was left unchanged"
                    )
                })?;
            Ok::<_, String>(pool)
        })
        .await?;
    Ok(state
        .database
        .get()
        .expect("initialized local gateway database")
        .clone())
}

pub(super) async fn load_settings(pool: &SqlitePool) -> Result<StoredGatewaySettings, String> {
    let row = sqlx::query(
        "SELECT enabled, port, allowed_extension_ids FROM gateway_settings WHERE id = 1",
    )
    .fetch_optional(pool)
    .await
    .map_err(|error| error.to_string())?;
    let Some(row) = row else {
        return Ok(StoredGatewaySettings::default());
    };
    let enabled: i64 = row.try_get("enabled").map_err(|error| error.to_string())?;
    let port: i64 = row.try_get("port").map_err(|error| error.to_string())?;
    let raw_ids: String = row
        .try_get("allowed_extension_ids")
        .map_err(|error| error.to_string())?;
    let allowed_extension_ids = serde_json::from_str::<Vec<String>>(&raw_ids).unwrap_or_default();
    Ok(StoredGatewaySettings {
        enabled: enabled != 0,
        port: u16::try_from(port).unwrap_or(DEFAULT_GATEWAY_PORT),
        allowed_extension_ids,
    })
}

pub(super) async fn save_settings(
    pool: &SqlitePool,
    request: &UpdateGatewaySettingsRequest,
) -> Result<StoredGatewaySettings, String> {
    if request.port < MIN_GATEWAY_PORT {
        return Err(format!(
            "gateway-port-must-be-unprivileged: port must be between {MIN_GATEWAY_PORT} and {MAX_GATEWAY_PORT}"
        ));
    }
    let cleaned_ids = sanitize_extension_ids(&request.allowed_extension_ids)?;
    let now = crate::foundation::clock::unix_time_millis()?;
    let serialized_ids = serde_json::to_string(&cleaned_ids).map_err(|error| error.to_string())?;
    sqlx::query(
        "INSERT INTO gateway_settings(id, enabled, port, allowed_extension_ids, updated_at) \
         VALUES(1, $1, $2, $3, $4) \
         ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled, port=excluded.port, \
         allowed_extension_ids=excluded.allowed_extension_ids, updated_at=excluded.updated_at",
    )
    .bind(if request.enabled { 1i64 } else { 0i64 })
    .bind(i64::from(request.port))
    .bind(serialized_ids)
    .bind(now)
    .execute(pool)
    .await
    .map_err(|error| error.to_string())?;
    Ok(StoredGatewaySettings {
        enabled: request.enabled,
        port: request.port,
        allowed_extension_ids: cleaned_ids,
    })
}

fn sanitize_extension_ids(raw: &[String]) -> Result<Vec<String>, String> {
    if raw.len() > MAX_EXTENSION_IDS {
        return Err(format!(
            "gateway-extension-allowlist-limit: at most {MAX_EXTENSION_IDS} extension IDs allowed"
        ));
    }
    let mut cleaned = Vec::new();
    for entry in raw {
        let trimmed = entry.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.len() > MAX_EXTENSION_ID_LENGTH
            || !trimmed.bytes().all(|b| {
                b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'@' | b'{' | b'}')
            })
        {
            return Err(format!("gateway-extension-id-invalid: {trimmed}"));
        }
        if !cleaned
            .iter()
            .any(|existing: &String| existing.eq_ignore_ascii_case(trimmed))
        {
            cleaned.push(trimmed.to_owned());
        }
    }
    Ok(cleaned)
}
