use serde::Serialize;
use serde_json::Value;
use sqlx::{Row, SqlitePool};
use tauri::ipc::Channel;
use ts_rs::TS;

use super::{
    load_run, run_rows, subscribe_to_changes, RunEventKind, RunObservation, StepState, WaitReason,
};
use crate::{foundation::app_error::AppError, spaces::db};

#[tauri::command]
pub async fn list_active_resource_runs(
    app: tauri::AppHandle,
) -> Result<Vec<RunObservation>, AppError> {
    let pool: &SqlitePool = db::pool(&app).await?;
    Ok(active_resource_runs(pool).await?)
}

pub(super) async fn active_resource_runs(pool: &SqlitePool) -> Result<Vec<RunObservation>, String> {
    let rows = sqlx::query(
        "SELECT * FROM spaces_runs WHERE kind IN ('workflow','action')
         AND parent_run_id IS NULL AND completed_at IS NULL ORDER BY created_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;
    rows.iter()
        .map(run_rows::parse_observation)
        .collect::<Result<_, _>>()
}

async fn latest_event_sequence(pool: &SqlitePool, run_id: &str) -> Result<i64, String> {
    sqlx::query_scalar("SELECT COALESCE(MAX(sequence), 0) FROM spaces_run_events WHERE run_id = $1")
        .bind(run_id)
        .fetch_one(pool)
        .await
        .map_err(db::sql_error)
}

#[tauri::command]
pub async fn observe_run(
    app: tauri::AppHandle,
    run_id: String,
    updates: Channel<RunObservation>,
) -> Result<(), AppError> {
    let pool = db::pool(&app).await?;
    let mut changes = subscribe_to_changes();
    let mut last_sent = None;
    loop {
        let run = load_run(pool, &run_id).await?;
        let event_seq = latest_event_sequence(pool, &run_id).await?;
        let signature = (run.state_version, run.activity.clone(), event_seq);
        if last_sent.as_ref() != Some(&signature) || run.state.is_terminal() {
            updates
                .send(run.clone())
                .map_err(|error| error.to_string())?;
            last_sent = Some(signature);
        }
        if run.state.is_terminal() {
            return Ok(());
        }
        changes.changed().await.map_err(|error| error.to_string())?;
    }
}

#[cfg(test)]
mod tests;

#[derive(Clone, Debug, Serialize, TS)]
#[ts(export_to = "spaces/StepObservation.ts")]
#[serde(rename_all = "camelCase")]
pub struct StepObservation {
    pub id: String,
    pub run_id: String,
    pub definition_node_id: String,
    pub instance_path: String,
    pub node_kind: String,
    pub state: StepState,
    pub state_version: i64,
    pub resolved_input: Value,
    pub output: Option<Value>,
    pub wait_reason: Option<WaitReason>,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Serialize, TS)]
#[ts(export_to = "spaces/RunEvent.ts")]
#[serde(rename_all = "camelCase")]
pub struct RunEvent {
    pub sequence: i64,
    pub run_id: String,
    pub step_instance_id: Option<String>,
    pub attempt_id: Option<String>,
    pub kind: RunEventKind,
    pub payload: Value,
    pub created_at: i64,
}

pub async fn list_steps(pool: &SqlitePool, run_id: &str) -> Result<Vec<StepObservation>, String> {
    let rows = sqlx::query(
        "SELECT id,run_id,definition_node_id,instance_path,node_kind,state,
        state_version,resolved_input,output,wait_reason,updated_at FROM spaces_run_steps
        WHERE run_id=$1 ORDER BY created_at,id",
    )
    .bind(run_id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;
    rows.iter().map(parse_step).collect()
}

pub async fn list_events(
    pool: &SqlitePool,
    run_id: &str,
    after_sequence: i64,
) -> Result<Vec<RunEvent>, String> {
    let rows = sqlx::query(
        "SELECT sequence,run_id,step_instance_id,attempt_id,kind,payload,created_at
        FROM spaces_run_events WHERE run_id=$1 AND sequence>$2 ORDER BY sequence LIMIT 1000",
    )
    .bind(run_id)
    .bind(after_sequence)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;
    rows.iter().map(parse_event).collect()
}

fn parse_step(row: &sqlx::sqlite::SqliteRow) -> Result<StepObservation, String> {
    Ok(StepObservation {
        id: get(row, "id")?,
        run_id: get(row, "run_id")?,
        definition_node_id: get(row, "definition_node_id")?,
        instance_path: get(row, "instance_path")?,
        node_kind: get(row, "node_kind")?,
        state: parse_enum(row, "state")?,
        state_version: get(row, "state_version")?,
        resolved_input: parse_json(row, "resolved_input")?,
        output: parse_optional_json(row, "output")?,
        wait_reason: parse_optional_enum(row, "wait_reason")?,
        updated_at: get(row, "updated_at")?,
    })
}

fn parse_event(row: &sqlx::sqlite::SqliteRow) -> Result<RunEvent, String> {
    Ok(RunEvent {
        sequence: get(row, "sequence")?,
        run_id: get(row, "run_id")?,
        step_instance_id: get(row, "step_instance_id")?,
        attempt_id: get(row, "attempt_id")?,
        kind: parse_enum(row, "kind")?,
        payload: parse_json(row, "payload")?,
        created_at: get(row, "created_at")?,
    })
}

fn get<T>(row: &sqlx::sqlite::SqliteRow, field: &str) -> Result<T, String>
where
    T: for<'row> sqlx::Decode<'row, sqlx::Sqlite> + sqlx::Type<sqlx::Sqlite>,
{
    row.try_get(field).map_err(db::sql_error)
}

fn parse_json(row: &sqlx::sqlite::SqliteRow, field: &str) -> Result<Value, String> {
    serde_json::from_str(&get::<String>(row, field)?).map_err(db::json_error)
}

fn parse_optional_json(
    row: &sqlx::sqlite::SqliteRow,
    field: &str,
) -> Result<Option<Value>, String> {
    get::<Option<String>>(row, field)?
        .map(|value| serde_json::from_str(&value).map_err(db::json_error))
        .transpose()
}

fn parse_enum<T: serde::de::DeserializeOwned>(
    row: &sqlx::sqlite::SqliteRow,
    field: &str,
) -> Result<T, String> {
    serde_json::from_value(Value::String(get(row, field)?)).map_err(db::json_error)
}

fn parse_optional_enum<T: serde::de::DeserializeOwned>(
    row: &sqlx::sqlite::SqliteRow,
    field: &str,
) -> Result<Option<T>, String> {
    get::<Option<String>>(row, field)?
        .map(|value| serde_json::from_value(Value::String(value)).map_err(db::json_error))
        .transpose()
}
