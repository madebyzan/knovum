use crate::foundation::desktop_tasks::{DesktopTask, DesktopTaskCategory, DesktopTaskState};
use sqlx::{Row, SqlitePool};

pub(crate) async fn snapshot(pool: &SqlitePool) -> Result<Vec<DesktopTask>, String> {
    let cutoff = crate::foundation::clock::unix_time_millis()? - 600_000;
    let rows = sqlx::query(
        "SELECT r.id, r.state, r.wait_reason, r.created_at, \
                r.home_space_id, s.title AS space_title, \
                COALESCE(b.conversation_id, e.id) AS conversation_id \
         FROM spaces_runs r \
         LEFT JOIN spaces s ON s.id = r.home_space_id \
         LEFT JOIN spaces_builtin_agent_tasks b ON b.run_id = r.id \
         LEFT JOIN spaces_external_agent_conversations e ON e.run_id = r.id \
         WHERE r.parent_run_id IS NULL \
           AND (r.completed_at IS NULL OR r.completed_at > $1)",
    )
    .bind(cutoff)
    .fetch_all(pool)
    .await
    .map_err(crate::spaces::db::sql_error)?;

    rows.iter()
        .map(|row| {
            let state: String = row.try_get("state").map_err(crate::spaces::db::sql_error)?;
            let wait_reason: Option<String> = row
                .try_get("wait_reason")
                .map_err(crate::spaces::db::sql_error)?;
            let state = match state.as_str() {
                "queued" => DesktopTaskState::Queued,
                "running" => DesktopTaskState::Running,
                "waiting" if wait_reason.as_deref() == Some("executor") => {
                    DesktopTaskState::Running
                }
                "waiting" | "paused" => DesktopTaskState::Attention,
                "succeeded" => DesktopTaskState::Succeeded,
                "failed" | "completed_with_errors" => DesktopTaskState::Failed,
                "cancelled" => DesktopTaskState::Cancelled,
                _ => return Err("invalid durable Run task state".into()),
            };
            Ok(DesktopTask {
                id: row.try_get("id").map_err(crate::spaces::db::sql_error)?,
                state,
                progress: None,
                started_at: row
                    .try_get("created_at")
                    .map_err(crate::spaces::db::sql_error)?,
                category: DesktopTaskCategory::AgentRun,
                space_id: row
                    .try_get("home_space_id")
                    .map_err(crate::spaces::db::sql_error)?,
                space_title: row
                    .try_get("space_title")
                    .map_err(crate::spaces::db::sql_error)?,
                node_id: None,
                conversation_id: row
                    .try_get("conversation_id")
                    .map_err(crate::spaces::db::sql_error)?,
                batch_key: None,
            })
        })
        .collect()
}
