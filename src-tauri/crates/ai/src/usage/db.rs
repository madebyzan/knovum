use sqlx::{migrate::Migrator, SqlitePool};
use tokio::sync::OnceCell;

use crate::AiRuntime;

static DATABASE: OnceCell<SqlitePool> = OnceCell::const_new();
static MIGRATOR: Migrator = sqlx::migrate!("../../src/ai/usage/migrations");

pub(crate) fn migrator() -> &'static Migrator {
    &MIGRATOR
}

pub async fn initialize(runtime: &AiRuntime) -> Result<(), String> {
    let _ = pool(runtime).await?;
    Ok(())
}

pub async fn pool(runtime: &AiRuntime) -> Result<&'static SqlitePool, String> {
    DATABASE
        .get_or_try_init(|| async {
            let pool = knovum_sqlite::connect_feature_database(
                runtime.paths(),
                runtime.maintenance_gate(),
                "ai-usage.db",
            )
            .await?;
            MIGRATOR
                .run(&pool)
                .await
                .map_err(|error| format!("Failed to migrate AI usage database: {error}"))?;
            knovum_sqlite::optimize(&pool).await;
            Ok(pool)
        })
        .await
}

pub fn initialized_pool() -> Result<&'static SqlitePool, String> {
    DATABASE
        .get()
        .ok_or_else(|| "AI usage database is not initialized".to_owned())
}
