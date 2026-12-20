mod action;
mod action_source;
#[cfg(test)]
mod tests;

use std::{fs, path::PathBuf};

use serde_json::{Map, Value};
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

pub(crate) use action::render_for_action;
#[cfg(test)]
pub(crate) use action::RenderDocumentRequest;

use crate::{
    foundation::{app_error::AppError, scratch_file::ScratchFile},
    spaces::{
        actions::catalog::parameters::RenderDocumentFormat, assets::PreparedAsset,
        knowledge::revision,
    },
};
use knovum_documents::generation::{input::DocumentInput, worker};

pub(crate) struct RenderedDocumentAsset {
    pub(crate) asset_path: PathBuf,
    pub(crate) file_name: String,
    pub(crate) title: String,
    pub(crate) prepared: PreparedAsset,
}

/// Renders `input` through Knovum's out-of-process document worker, writes it atomically to
/// `asset_path` inside the Space's managed asset directory, and runs inspection + preview +
/// extraction so the settled `file` node is immediately readable, previewable, and searchable.
pub(crate) async fn render_to_managed_file(
    app: &AppHandle,
    asset_path: PathBuf,
    title: String,
    format: RenderDocumentFormat,
    input: DocumentInput,
    cancellation: &CancellationToken,
) -> Result<RenderedDocumentAsset, AppError> {
    let snapshots = input.snapshots();
    let bytes = worker::render(format.document_format(), input, cancellation).await?;
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("Document rendering was cancelled"));
    }
    let clean_title = clean_display_title(&title, format);
    let file_name = rendered_file_name(&clean_title, format);
    let app_for_write = app.clone();
    let path_for_write = asset_path.clone();
    let name_for_write = file_name.clone();
    let cancel_for_write = cancellation.clone();
    let prepared = crate::foundation::blocking::run(move || {
        for snapshot in snapshots {
            snapshot.verify_current()?;
        }
        let scratch = ScratchFile::new(path_for_write.clone());
        if let Some(parent) = path_for_write.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        fs::write(&path_for_write, &bytes).map_err(|error| error.to_string())?;
        let asset = crate::spaces::enrichment::refresh::inspect_managed_asset(
            &app_for_write,
            &path_for_write,
            &name_for_write,
            &cancel_for_write,
        )?;
        scratch.retain();
        Ok::<PreparedAsset, String>(asset)
    })
    .await?;

    Ok(RenderedDocumentAsset {
        asset_path,
        file_name,
        title: clean_title,
        prepared,
    })
}

/// Settles a rendered file asset onto its pending `file` node payload JSON.
pub(crate) fn apply_rendered_file(
    payload: &mut Value,
    rendered: &RenderedDocumentAsset,
    now: i64,
) -> Result<(), AppError> {
    let object = payload
        .as_object_mut()
        .ok_or("Pending file node payload is invalid")?;
    let asset_path = rendered.asset_path.to_string_lossy().into_owned();
    let source_revision = rendered
        .prepared
        .source_revision
        .as_deref()
        .ok_or("Rendered file asset has no content revision")?;
    object.insert("kind".into(), "file".into());
    object.insert("title".into(), rendered.title.clone().into());
    object.insert("fileName".into(), rendered.file_name.clone().into());
    object.insert("assetPath".into(), asset_path.into());
    object.insert("sourceRevision".into(), source_revision.into());
    insert_optional_u64(object, "sizeBytes", rendered.prepared.size_bytes);
    object.insert(
        "modifiedAt".into(),
        rendered
            .prepared
            .modified_at
            .unwrap_or(now.max(0) as u64)
            .into(),
    );
    insert_optional_str(
        object,
        "previewPath",
        rendered.prepared.preview_path.as_deref(),
    );
    insert_optional_str(
        object,
        "previewText",
        rendered.prepared.preview_text.as_deref(),
    );
    insert_optional_u32(object, "intrinsicWidth", rendered.prepared.intrinsic_width);
    insert_optional_u32(
        object,
        "intrinsicHeight",
        rendered.prepared.intrinsic_height,
    );
    insert_optional_str(
        object,
        "extractedText",
        rendered.prepared.extracted_text.as_deref(),
    );
    if let Some(coverage) = &rendered.prepared.document_coverage {
        object.insert("documentCoverage".into(), coverage.clone());
    } else {
        object.remove("documentCoverage");
    }
    object.remove("processingState");
    object.remove("derivationState");
    revision::apply(payload).map(|_| ()).map_err(AppError::from)
}

pub(crate) fn pending_file_payload(
    app: &AppHandle,
    prefix: &str,
    title: &str,
    format: RenderDocumentFormat,
) -> Result<Value, AppError> {
    let clean_title = clean_display_title(title, format);
    let file_name = rendered_file_name(&clean_title, format);
    let asset_path = super::output_paths::reserve(app, prefix, format.extension())?;
    Ok(serde_json::json!({
        "kind": "file",
        "title": clean_title,
        "fileName": file_name,
        "assetPath": asset_path,
        "processingState": "processing",
    }))
}

pub(crate) fn clean_display_title(raw: &str, format: RenderDocumentFormat) -> String {
    let trimmed = raw.trim();
    let suffix = format!(".{}", format.extension());
    let without_ext = trimmed
        .len()
        .checked_sub(suffix.len())
        .filter(|&start| {
            trimmed
                .get(start..)
                .is_some_and(|tail| tail.eq_ignore_ascii_case(&suffix))
        })
        .map(|start| &trimmed[..start])
        .unwrap_or(trimmed)
        .trim();
    if without_ext.is_empty() {
        "Document".to_owned()
    } else {
        without_ext.to_owned()
    }
}

pub(crate) fn rendered_file_name(title: &str, format: RenderDocumentFormat) -> String {
    let sanitized: String = title
        .chars()
        .map(|ch| match ch {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\0' => '-',
            ch if ch.is_control() => ' ',
            ch => ch,
        })
        .collect::<String>()
        .trim()
        .trim_matches('.')
        .to_owned();
    let stem = if sanitized.is_empty() {
        "Document"
    } else {
        sanitized.as_str()
    };
    format!("{stem}.{}", format.extension())
}

fn insert_optional_str(object: &mut Map<String, Value>, key: &str, value: Option<&str>) {
    if let Some(value) = value {
        object.insert(key.into(), value.into());
    } else {
        object.remove(key);
    }
}

fn insert_optional_u64(object: &mut Map<String, Value>, key: &str, value: Option<u64>) {
    if let Some(value) = value {
        object.insert(key.into(), value.into());
    } else {
        object.remove(key);
    }
}

fn insert_optional_u32(object: &mut Map<String, Value>, key: &str, value: Option<u32>) {
    if let Some(value) = value {
        object.insert(key.into(), value.into());
    } else {
        object.remove(key);
    }
}
