use serde_json::{json, Value};
use sqlx::{Sqlite, Transaction};
use tauri::AppHandle;

use super::create::{commit_node, PreparedNode};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::ImportResourceParameters,
        authorization::Principal,
        db,
        ingestion::{
            contracts::{sanitize_tags, PreparedCapture},
            resource_import::{prepare_resource_import, ResourceImportSource},
        },
    },
};

/// Pre-transaction local copy / remote download, SHA-256 hashing, and media inspection for
/// `import-resource` so SQLite's write lock is never held during disk or network I/O.
pub(crate) async fn prepare_asset(
    app: &AppHandle,
    parameters: &Value,
) -> Result<PreparedCapture, AppError> {
    let input: ImportResourceParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let source = ResourceImportSource::parse(input.file_path, input.url)?;
    let tags = input.tags.unwrap_or_default();
    prepare_resource_import(app, source, input.title.as_deref(), input.file_name, &tags).await
}

#[allow(clippy::too_many_arguments)]
pub(crate) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    app: Option<&AppHandle>,
    principal: &Principal,
    run_id: Option<&str>,
    space_id: &str,
    parameters: &Value,
    pre_prepared: Option<PreparedCapture>,
    now: i64,
) -> Result<Value, AppError> {
    let input: ImportResourceParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let clean_tags = match input.tags.as_deref() {
        Some(tags) => sanitize_tags(tags)?,
        None => Vec::new(),
    };
    let section_id = input
        .section_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);

    let capture = match pre_prepared {
        Some(existing) => existing,
        None => {
            let app = app.ok_or_else(|| {
                AppError::internal("import-resource requires an active desktop AppHandle")
            })?;
            prepare_asset(app, parameters).await?
        }
    };

    let mut prepared = PreparedNode {
        kind: capture.kind,
        width: capture.width,
        height: capture.height,
        data: capture.data,
        embedded_node_ids: Vec::new(),
        cited_node_ids: Vec::new(),
        citations: Vec::new(),
    };
    if !clean_tags.is_empty() {
        prepared.data["tags"] = json!(clean_tags);
    }

    commit_node(
        tx,
        principal,
        run_id,
        space_id,
        section_id.as_deref(),
        prepared,
        now,
    )
    .await
}
