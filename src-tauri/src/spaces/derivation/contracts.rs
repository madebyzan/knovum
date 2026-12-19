use serde::Serialize;
use serde_json::Value;
use sqlx::{Executor, Sqlite};

/// Authority proving the current run still holds an active execution epoch.
#[derive(Clone, Debug)]
pub(crate) struct ExecutionAuthority {
    pub run_id: String,
    pub execution_epoch: i64,
}

impl ExecutionAuthority {
    pub(super) async fn require_active<'e, E>(&self, executor: E) -> Result<(), String>
    where
        E: Executor<'e, Database = Sqlite>,
    {
        require_active_execution(executor, &self.run_id, self.execution_epoch).await
    }
}

pub(super) async fn require_active_execution<'e, E>(
    executor: E,
    run_id: &str,
    execution_epoch: i64,
) -> Result<(), String>
where
    E: Executor<'e, Database = Sqlite>,
{
    let active: Option<i64> = sqlx::query_scalar(
        "SELECT 1 FROM spaces_runs WHERE id=$1 AND execution_epoch=$2 AND state='running'
         AND cancel_requested_at IS NULL AND completed_at IS NULL",
    )
    .bind(run_id)
    .bind(execution_epoch)
    .fetch_optional(executor)
    .await
    .map_err(crate::spaces::db::sql_error)?;
    active
        .map(|_| ())
        .ok_or_else(|| "action-execution-stale: Run was cancelled, completed, or superseded".into())
}

/// What a derivation settled into the node it reserved. Lineage is not part of this: a derived
/// node's `derives-from` Relations are created when the node is reserved, so by the time it
/// settles they already exist on the canvas.
#[derive(Serialize, ts_rs::TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase")]
pub struct CompletedDerivationOutput {
    pub node_id: String,
    pub data: Value,
}
