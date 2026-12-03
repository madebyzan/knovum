pub mod batch;
mod capture;
pub(crate) mod document;
pub mod document_resource;
mod files;
mod image;
mod jobs;
pub(super) mod markdown_file;
mod media;
mod targets;

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

use serde_json::Value;
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use self::targets::{Export, Managed};
use crate::foundation::app_error::AppError;
use crate::spaces::db;

/// What one resource can be saved as, and why anything further is unavailable.
#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportFormats {
    /// The offered formats, in order; the first is the resource's own format.
    pub formats: Vec<String>,
    /// Why the engine offers nothing, when the resource's content is outside a contract. A
    /// resource whose kind simply has no engine format states nothing, because nothing is wrong.
    pub unavailable: Option<String>,
}

/// Lists the formats one resource can be saved as, own format first, and why
/// anything further is unavailable.
///
/// A conversion carries the same content as its source, so it belongs to the
/// destination the user picks rather than to a new resource on the canvas. The
/// chosen format is therefore the whole format instruction, and this is the only
/// place that decides which formats a resource admits.
#[tauri::command]
pub async fn list_export_formats(
    app: AppHandle,
    space_id: String,
    node_id: String,
) -> Result<ExportFormats, AppError> {
    Ok(targets::of(&load(&app, &space_id, &node_id).await?)?)
}

#[tauri::command]
pub async fn export_resource(
    app: AppHandle,
    space_id: String,
    node_id: String,
    destination_path: String,
    job_id: String,
    rendered_diagrams: Option<BTreeMap<String, String>>,
) -> Result<(), AppError> {
    let (cancellation, _lease) = jobs::begin(&job_id)?;
    let payload = load(&app, &space_id, &node_id).await?;
    let written = write(
        app,
        &node_id,
        payload,
        PathBuf::from(destination_path),
        &cancellation,
        rendered_diagrams.unwrap_or_default(),
    )
    .await;
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("The export was cancelled"));
    }
    written
}

async fn write(
    app: AppHandle,
    node_id: &str,
    payload: Value,
    destination: PathBuf,
    cancellation: &CancellationToken,
    rendered_diagrams: BTreeMap<String, String>,
) -> Result<(), AppError> {
    match targets::requested(&payload, &destination)? {
        Export::Document(format) => {
            document::write(
                &app,
                node_id,
                &payload,
                format,
                &destination,
                cancellation,
                rendered_diagrams,
            )
            .await
        }
        Export::Summary => {
            let summary = capture::summary(&payload)?;
            Ok(crate::foundation::blocking::run(move || {
                files::write(&app, &destination, summary.as_bytes())
            })
            .await?)
        }
        Export::Managed(managed) => {
            if matches!(managed, Managed::Original) && payload["kind"] == "file" {
                if let Some(format) = document_format_for_destination(&destination) {
                    if let Some(source_markdown) =
                        document::load_grounded_source_markdown(&app, node_id).await?
                    {
                        return document::write_standalone_markdown(
                            &app,
                            &payload,
                            &source_markdown,
                            format,
                            &destination,
                            cancellation,
                        )
                        .await;
                    }
                }
            }
            let source = managed_source(&payload)?;
            let edit = payload.get("imageEdit").cloned().unwrap_or(Value::Null);
            write_managed(
                app,
                source,
                managed,
                edit,
                destination,
                cancellation.clone(),
            )
            .await
        }
    }
}

/// Writes managed bytes along the route the destination chose: as they are, as the picture they
/// render to with `edit` applied, or as a recording encoded again.
async fn write_managed(
    app: AppHandle,
    source: ManagedSource,
    managed: Managed,
    edit: Value,
    destination: PathBuf,
    cancellation: CancellationToken,
) -> Result<(), AppError> {
    Ok(crate::foundation::blocking::run(move || match managed {
        Managed::Original => files::copy(&app, &source.path, &destination),
        Managed::Image(encoding) => image::write(&app, &source, &edit, encoding, &destination),
        Managed::Media(target) => media::transcode(
            &app,
            &source.path,
            &source.revision,
            target,
            &destination,
            &cancellation,
        ),
    })
    .await?)
}

#[tauri::command]
pub fn cancel_resource_export(job_id: String) -> Result<bool, AppError> {
    Ok(jobs::cancel(&job_id)?)
}

/// Saves a managed file the Renderer already knows the path of, such as a
/// published speech stem, without reading it as a canvas resource.
#[tauri::command]
pub async fn export_asset(
    app: AppHandle,
    source_path: String,
    destination_path: String,
) -> Result<(), AppError> {
    Ok(crate::foundation::blocking::run(move || {
        files::copy(&app, Path::new(&source_path), Path::new(&destination_path))
    })
    .await?)
}

/// Saves text the Renderer serialized from content it already holds, such as a
/// Markdown document, a website summary or a section outline.
#[tauri::command]
pub async fn export_text(
    app: AppHandle,
    destination_path: String,
    text: String,
) -> Result<(), AppError> {
    Ok(crate::foundation::blocking::run(move || {
        let destination = Path::new(&destination_path);
        if markdown_file::is_markdown_destination(destination) {
            markdown_file::write_markdown(&app, destination, &text)
        } else {
            files::write(&app, destination, text.as_bytes())
        }
    })
    .await?)
}

fn document_format_for_destination(
    destination: &Path,
) -> Option<crate::documents::generation::DocumentFormat> {
    use crate::documents::generation::DocumentFormat;
    let ext = destination.extension()?.to_str()?;
    if ext.eq_ignore_ascii_case("pdf") {
        Some(DocumentFormat::Pdf)
    } else if ext.eq_ignore_ascii_case("docx") {
        Some(DocumentFormat::Docx)
    } else if ext.eq_ignore_ascii_case("pptx") {
        Some(DocumentFormat::Pptx)
    } else if ext.eq_ignore_ascii_case("html") {
        Some(DocumentFormat::Html)
    } else if ext.eq_ignore_ascii_case("txt") {
        Some(DocumentFormat::Text)
    } else {
        None
    }
}

/// A managed asset, as the database records it.
struct ManagedSource {
    path: PathBuf,
    revision: String,
}

fn managed_source(payload: &Value) -> Result<ManagedSource, String> {
    Ok(ManagedSource {
        path: PathBuf::from(
            payload
                .get("assetPath")
                .and_then(Value::as_str)
                .ok_or("The resource file is unavailable")?,
        ),
        revision: payload
            .get("sourceRevision")
            .and_then(Value::as_str)
            .ok_or("The resource has no published revision")?
            .to_owned(),
    })
}

async fn load(app: &AppHandle, space_id: &str, node_id: &str) -> Result<Value, AppError> {
    let encoded: String = sqlx::query_scalar(
        "SELECT data FROM spaces_nodes WHERE id=$1 AND space_id=$2 AND deleted_at IS NULL",
    )
    .bind(node_id)
    .bind(space_id)
    .fetch_optional(db::pool(app).await?)
    .await
    .map_err(db::sql_error)?
    .ok_or("The resource is no longer in this Space")?;
    serde_json::from_str(&encoded)
        .map_err(db::json_error)
        .map_err(AppError::from)
}

#[cfg(test)]
mod tests;
