pub(crate) mod citations;
mod images;
mod source;

use std::{collections::BTreeMap, path::Path};

use serde_json::Value;
use tokio_util::sync::CancellationToken;

use super::files;
use crate::documents::generation::{worker, DocumentFormat};
use crate::foundation::app_error::AppError;

/// Controls whether workspace citation pills are embedded when rendering a document.
///
/// - `Workspace`: documents created and read inside Knovum render inline clickable citation badges
///   (`https://knovum.local/cite/{n}`) backed by `spaces_grounded_documents`, with no appended
///   `Sources` section.
/// - `Standalone`: documents exported outside Knovum strip all workspace citations so external
///   files contain pure standalone prose without non-routable workspace references.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CitationMode {
    Workspace,
    Standalone,
}

pub(crate) async fn load_workspace_input(
    app: &tauri::AppHandle,
    node_id: &str,
    payload: &Value,
    format: DocumentFormat,
) -> Result<crate::documents::generation::input::DocumentInput, AppError> {
    source::load(
        app,
        node_id,
        payload,
        format,
        CitationMode::Workspace,
        BTreeMap::new(),
    )
    .await
}

pub(super) async fn load_grounded_source_markdown(
    app: &tauri::AppHandle,
    node_id: &str,
) -> Result<Option<String>, AppError> {
    let pool = crate::spaces::db::pool(app).await?;
    Ok(citations::load_source_markdown(pool, node_id).await?)
}

pub(crate) fn load_images(
    app: &tauri::AppHandle,
    content: &Value,
    markdown: Option<&str>,
) -> Result<Vec<crate::documents::generation::document::ImageSource>, String> {
    images::load(app, content, markdown)
}

/// Serializes the resource into the requested format for external export (always `Standalone`,
/// stripping workspace citation anchors and omitting workspace source lists).
pub(super) async fn write(
    app: &tauri::AppHandle,
    node_id: &str,
    payload: &Value,
    format: DocumentFormat,
    destination: &Path,
    cancellation: &CancellationToken,
    rendered_diagrams: BTreeMap<String, String>,
) -> Result<(), AppError> {
    let input = source::load(
        app,
        node_id,
        payload,
        format,
        CitationMode::Standalone,
        rendered_diagrams,
    )
    .await?;
    write_input(app, input, format, destination, cancellation).await
}

pub(super) async fn write_standalone_markdown(
    app: &tauri::AppHandle,
    payload: &Value,
    source_markdown: &str,
    format: DocumentFormat,
    destination: &Path,
    cancellation: &CancellationToken,
) -> Result<(), AppError> {
    let input = source::standalone_file_markdown(payload, source_markdown)?;
    write_input(app, input, format, destination, cancellation).await
}

async fn write_input(
    app: &tauri::AppHandle,
    input: crate::documents::generation::input::DocumentInput,
    format: DocumentFormat,
    destination: &Path,
    cancellation: &CancellationToken,
) -> Result<(), AppError> {
    let snapshots = input.snapshots();
    let bytes = worker::render(format, input, cancellation).await?;
    crate::foundation::blocking::run({
        let app = app.clone();
        let destination = destination.to_owned();
        move || {
            for snapshot in snapshots {
                snapshot.verify_current()?;
            }
            files::write(&app, &destination, &bytes)
        }
    })
    .await?;
    Ok(())
}
