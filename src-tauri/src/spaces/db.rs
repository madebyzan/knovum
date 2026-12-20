use sqlx::SqlitePool;
use tauri::{AppHandle, Runtime};

use crate::foundation::tauri_paths::{TauriAppPaths, TauriMaintenanceGate};

pub use knovum_spaces_db::{begin_write, json_error, require_one, sql_error};
#[cfg(test)]
pub use knovum_spaces_db::{migrate, migrator};

pub async fn pool<R: Runtime>(app: &AppHandle<R>) -> Result<&'static SqlitePool, String> {
    knovum_spaces_db::pool(&TauriAppPaths(app), &TauriMaintenanceGate(app)).await
}
