use sqlx::{migrate::Migrator, SqlitePool};

use super::ExtensionRuntime;

static MIGRATOR: Migrator = sqlx::migrate!("../../src/extensions/migrations");

pub(crate) fn migrator() -> &'static Migrator {
    &MIGRATOR
}

pub(super) async fn pool(runtime: &ExtensionRuntime) -> Result<SqlitePool, String> {
    let state = runtime.state();
    state
        .database
        .get_or_try_init(|| async {
            let pool = knovum_sqlite::connect_feature_database(
                runtime.paths(),
                runtime.maintenance_gate(),
                "extensions.db",
            )
            .await?;
            MIGRATOR.run(&pool).await.map_err(|error| {
                format!(
                    "extensions-database-migration-failed: {error}; extensions.db was left unchanged"
                )
            })?;
            Ok::<_, String>(pool)
        })
        .await?;
    Ok(state
        .database
        .get()
        .expect("initialized extension database")
        .clone())
}

pub(super) fn encode(value: &impl serde::Serialize) -> Result<String, String> {
    serde_json::to_string(value).map_err(|error| error.to_string())
}

pub(super) fn decode<T: serde::de::DeserializeOwned>(document: &str) -> Result<T, String> {
    serde_json::from_str(document).map_err(|error| format!("extensions-data-invalid: {error}"))
}
