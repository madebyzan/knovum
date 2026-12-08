use std::sync::atomic::{AtomicU64, Ordering};

use sqlx::{Row, SqlitePool};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use super::contracts::{
    GatewayAuditEntry, GatewayAuditOperation, GatewayAuditOutcome, GatewayClientSurface,
    LocalGatewayChangeEvent, LocalGatewayChangeKind,
};

const MAX_AUDIT_ROWS: i64 = 500;
static WRITE_COUNTER: AtomicU64 = AtomicU64::new(0);

pub(super) struct AuditEvent<'a> {
    pub(super) client_id: Option<&'a str>,
    pub(super) client_name: &'a str,
    pub(super) surface: GatewayClientSurface,
    pub(super) operation: GatewayAuditOperation,
    pub(super) space_id: Option<&'a str>,
    pub(super) outcome: GatewayAuditOutcome,
    pub(super) summary: Option<&'a str>,
}

pub(super) async fn record_audit(
    pool: &SqlitePool,
    app: Option<&AppHandle>,
    event: AuditEvent<'_>,
) {
    let Ok(now) = crate::foundation::clock::unix_time_millis() else {
        return;
    };
    let truncated_summary = event
        .summary
        .map(|text| text.chars().take(240).collect::<String>());
    if let Err(error) = sqlx::query(
        "INSERT INTO gateway_audit_log(id, client_id, client_name, surface, operation, space_id, outcome, summary, created_at) \
         VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9)",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(event.client_id)
    .bind(event.client_name)
    .bind(event.surface.as_str())
    .bind(event.operation.as_str())
    .bind(event.space_id)
    .bind(event.outcome.as_str())
    .bind(truncated_summary)
    .bind(now)
    .execute(pool)
    .await
    {
        log::warn!(
            "local_gateway failed to record audit entry ({}): {error}",
            event.operation.as_str()
        );
        return;
    }

    if WRITE_COUNTER
        .fetch_add(1, Ordering::Relaxed)
        .is_multiple_of(16)
    {
        if let Err(error) = sqlx::query(
            "DELETE FROM gateway_audit_log WHERE id NOT IN \
             (SELECT id FROM gateway_audit_log ORDER BY created_at DESC LIMIT $1)",
        )
        .bind(MAX_AUDIT_ROWS)
        .execute(pool)
        .await
        {
            log::warn!("local_gateway failed to prune audit log: {error}");
        }
    }

    if let Some(app_handle) = app {
        let _ = app_handle.emit(
            crate::foundation::tauri_events::LOCAL_GATEWAY_CHANGED,
            LocalGatewayChangeEvent {
                kind: LocalGatewayChangeKind::Audit,
                client_name: None,
            },
        );
    }
}

pub(super) async fn list_audit_log(
    pool: &SqlitePool,
    limit: u32,
) -> Result<Vec<GatewayAuditEntry>, String> {
    let bounded = i64::from(limit.clamp(1, 200));
    let rows = sqlx::query(
        "SELECT id, client_id, client_name, surface, operation, space_id, outcome, summary, created_at \
         FROM gateway_audit_log ORDER BY created_at DESC LIMIT $1",
    )
    .bind(bounded)
    .fetch_all(pool)
    .await
    .map_err(|error| error.to_string())?;
    rows.into_iter()
        .map(|row| {
            let surface_raw: String = row.try_get("surface").map_err(|error| error.to_string())?;
            let operation_raw: String = row
                .try_get("operation")
                .map_err(|error| error.to_string())?;
            let outcome_raw: String = row.try_get("outcome").map_err(|error| error.to_string())?;
            Ok(GatewayAuditEntry {
                id: row.try_get("id").map_err(|error| error.to_string())?,
                client_id: row
                    .try_get("client_id")
                    .map_err(|error| error.to_string())?,
                client_name: row
                    .try_get("client_name")
                    .map_err(|error| error.to_string())?,
                surface: GatewayClientSurface::parse(&surface_raw)?,
                operation: GatewayAuditOperation::parse(&operation_raw)?,
                space_id: row.try_get("space_id").map_err(|error| error.to_string())?,
                outcome: GatewayAuditOutcome::parse(&outcome_raw)?,
                summary: row.try_get("summary").map_err(|error| error.to_string())?,
                created_at: row
                    .try_get("created_at")
                    .map_err(|error| error.to_string())?,
            })
        })
        .collect()
}

pub(super) async fn clear_audit_log(pool: &SqlitePool) -> Result<(), String> {
    sqlx::query("DELETE FROM gateway_audit_log")
        .execute(pool)
        .await
        .map_err(|error| error.to_string())?;
    Ok(())
}
