use super::super::{contracts::PluginInstallation, database};
use sqlx::SqlitePool;

pub(crate) async fn list(pool: &SqlitePool) -> Result<Vec<PluginInstallation>, String> {
    sqlx::query_scalar::<_, String>("SELECT document FROM plugins ORDER BY id")
        .fetch_all(pool)
        .await
        .map_err(|error| error.to_string())?
        .iter()
        .map(|document| database::decode(document))
        .collect()
}

pub(crate) async fn load(pool: &SqlitePool, plugin_id: &str) -> Result<PluginInstallation, String> {
    let document: String = sqlx::query_scalar("SELECT document FROM plugins WHERE id=$1")
        .bind(plugin_id)
        .fetch_optional(pool)
        .await
        .map_err(|error| error.to_string())?
        .ok_or("plugin-not-found")?;
    database::decode(&document)
}
