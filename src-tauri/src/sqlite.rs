use sqlx::SqlitePool;
use tauri::{AppHandle, Runtime};

pub use knovum_sqlite::{optimize, row_to_json, rows_to_json};

use crate::foundation::tauri_paths::{TauriAppPaths, TauriMaintenanceGate};

pub async fn connect_feature_database<R: Runtime>(
    app: &AppHandle<R>,
    filename: &str,
) -> Result<SqlitePool, String> {
    knovum_sqlite::connect_feature_database(
        &TauriAppPaths(app),
        &TauriMaintenanceGate(app),
        filename,
    )
    .await
}
