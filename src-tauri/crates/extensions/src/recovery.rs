use super::{connector_lifecycle, database, plugin_lifecycle, reclamation, ExtensionRuntime};

pub async fn ready(runtime: &ExtensionRuntime) -> Result<(), String> {
    let state = runtime.state();
    state
        .recovery
        .get_or_try_init(|| async {
            runtime.maintenance_gate().ready().await?;
            {
                let _guard = state.content_lock.lock().await;
                connector_lifecycle::cleanup::collect(runtime).await?;
            }
            plugin_lifecycle::reconcile_bundled_plugins(runtime).await
        })
        .await
        .copied()
}

pub async fn reconcile_snapshots(
    runtime: &ExtensionRuntime,
    retained_snapshots: &[String],
) -> Result<(), String> {
    ready(runtime).await?;
    let state = runtime.state();
    let _guard = state.content_lock.lock().await;
    let pool = database::pool(runtime).await?;
    let leases: Vec<String> = sqlx::query_scalar("SELECT snapshot_id FROM content_leases")
        .fetch_all(&pool)
        .await
        .map_err(|error| error.to_string())?;
    for id in leases
        .into_iter()
        .filter(|id| !retained_snapshots.contains(id))
    {
        sqlx::query("DELETE FROM content_leases WHERE snapshot_id=$1")
            .bind(id)
            .execute(&pool)
            .await
            .map_err(|error| error.to_string())?;
    }
    reclamation::collect(runtime).await
}
