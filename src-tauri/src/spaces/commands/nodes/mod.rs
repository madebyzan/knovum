use crate::foundation::app_error::AppError;
use tauri::{AppHandle, Runtime};

use contracts::{CreatedNodes, InsertNodesRequest, UpdateNodesRequest};

pub(crate) mod contracts;
mod insert;
mod update;

#[tauri::command]
pub async fn create_nodes<R: Runtime>(
    app: AppHandle<R>,
    request: InsertNodesRequest,
) -> Result<CreatedNodes, AppError> {
    insert_many(&app, request).await
}

#[tauri::command]
pub(crate) async fn update_nodes<R: Runtime>(
    app: AppHandle<R>,
    request: UpdateNodesRequest,
) -> Result<contracts::UpdateNodesResponse, AppError> {
    update_many(&app, request).await
}

#[cfg(test)]
pub(in crate::spaces) use crate::spaces::structure::node_updates::update_many_in_transaction;
pub use insert::insert_many;
pub(in crate::spaces) use update::update_many;

#[cfg(test)]
pub(in crate::spaces) mod tests;
