use std::path::PathBuf;

use serde_json::Value;
use tauri::{ipc::Channel, AppHandle};

use super::{GenerateGroundedDocumentRequest, GeneratedDocument, GroundedDocumentOutput};
use crate::documents::generation::{document::DocumentSource, input::DocumentInput};
use crate::foundation::app_error::AppError;
use crate::spaces::actions::catalog::parameters::RenderDocumentFormat;
use crate::spaces::derivation::{document_rendering, source_inputs, stage};
use crate::spaces::{
    assets, db,
    knowledge::{grounding, revision},
};

pub async fn complete(
    app: &AppHandle,
    request: &GenerateGroundedDocumentRequest,
    generated: GeneratedDocument,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
    stages: &Channel<String>,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<GroundedDocumentOutput, AppError> {
    if let Some(render_format) = request.output_format.render_format() {
        return complete_rendered(
            app,
            request,
            generated,
            render_format,
            authority,
            stages,
            cancellation,
        )
        .await;
    }
    complete_markdown(app, request, generated, authority, cancellation).await
}

async fn complete_markdown(
    app: &AppHandle,
    request: &GenerateGroundedDocumentRequest,
    generated: GeneratedDocument,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<GroundedDocumentOutput, AppError> {
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    let data: String = sqlx::query_scalar(
        "SELECT n.data FROM spaces_knowledge_derivations d JOIN spaces_nodes n ON n.id=d.output_node_id WHERE d.id=$1 AND d.status='running'",
    )
    .bind(&request.id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db::sql_error)?
    .ok_or("Grounded document derivation is no longer running")?;
    source_inputs::pin(&mut tx, &request.space_id, &request.inputs).await?;
    let now = crate::foundation::clock::unix_time_millis()?;
    let mut data: Value = serde_json::from_str(&data).map_err(db::json_error)?;
    apply_document(&mut data, generated.title.as_deref(), &generated.text)?;
    crate::spaces::knowledge::validation::validate_node(
        &mut tx,
        &request.space_id,
        "markdown",
        &data,
    )
    .await?;
    crate::spaces::derivation::persist_output_node(&mut tx, &request.output_node_id, &data, now)
        .await?;
    super::persistence::insert_grounded_row(
        &mut tx,
        &request.id,
        &generated.citations,
        &generated.execution_source,
        None,
    )
    .await?;
    sqlx::query(
        "UPDATE spaces_knowledge_derivations SET status='completed',completed_at=$1,updated_at=$1 WHERE id=$2",
    )
    .bind(now)
    .bind(&request.id)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled(
            "Grounded document creation was cancelled",
        ));
    }
    tx.commit().await.map_err(db::sql_error)?;
    Ok(GroundedDocumentOutput {
        node_id: request.output_node_id.clone(),
        data,
    })
}

async fn complete_rendered(
    app: &AppHandle,
    request: &GenerateGroundedDocumentRequest,
    generated: GeneratedDocument,
    format: RenderDocumentFormat,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
    stages: &Channel<String>,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<GroundedDocumentOutput, AppError> {
    let text = generated.text.trim();
    if text.is_empty() {
        return Err("Generated Markdown is empty".into());
    }
    stage(stages, "rendering")?;
    let pool = db::pool(app).await?;
    let pending_raw: String = sqlx::query_scalar(
        "SELECT n.data FROM spaces_knowledge_derivations d JOIN spaces_nodes n ON n.id=d.output_node_id WHERE d.id=$1 AND d.status='running'",
    )
    .bind(&request.id)
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?
    .ok_or("Grounded document derivation is no longer running")?;
    let pending: Value = serde_json::from_str(&pending_raw).map_err(db::json_error)?;
    let asset_path = pending
        .get("assetPath")
        .and_then(Value::as_str)
        .filter(|path| !path.trim().is_empty())
        .map(PathBuf::from)
        .ok_or("Pending generated file has no reserved assetPath")?;
    let fallback_title = pending
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("Document");
    let title = generated
        .title
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(fallback_title)
        .to_owned();
    let (workspace_markdown, inline_citations) =
        grounding::prompt::retain_valid_citations(text, &generated.citations);
    let input = DocumentInput::Markdown(DocumentSource {
        title: title.clone(),
        markdown: workspace_markdown,
        inline_citations,
        images: vec![],
        rendered_images: vec![],
    });
    let rendered = document_rendering::render_to_managed_file(
        app,
        asset_path,
        title,
        format,
        input,
        cancellation,
    )
    .await?;

    let commit =
        settle_rendered(app, request, &generated, &rendered, authority, cancellation).await;
    if commit.is_err() {
        let app = app.clone();
        let path = rendered.asset_path.clone();
        let _ =
            crate::foundation::blocking::run(move || assets::files::remove_asset(&app, path)).await;
    }
    Ok(GroundedDocumentOutput {
        node_id: request.output_node_id.clone(),
        data: commit?,
    })
}

async fn settle_rendered(
    app: &AppHandle,
    request: &GenerateGroundedDocumentRequest,
    generated: &GeneratedDocument,
    rendered: &document_rendering::RenderedDocumentAsset,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<Value, AppError> {
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    let data_raw: String = sqlx::query_scalar(
        "SELECT n.data FROM spaces_knowledge_derivations d JOIN spaces_nodes n ON n.id=d.output_node_id WHERE d.id=$1 AND d.status='running'",
    )
    .bind(&request.id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db::sql_error)?
    .ok_or("Grounded document derivation is no longer running")?;
    source_inputs::pin(&mut tx, &request.space_id, &request.inputs).await?;
    let now = crate::foundation::clock::unix_time_millis()?;
    let mut data: Value = serde_json::from_str(&data_raw).map_err(db::json_error)?;
    document_rendering::apply_rendered_file(&mut data, rendered, now)?;
    crate::spaces::knowledge::validation::validate_node(&mut tx, &request.space_id, "file", &data)
        .await?;
    crate::spaces::derivation::persist_output_node(&mut tx, &request.output_node_id, &data, now)
        .await?;
    super::persistence::insert_grounded_row(
        &mut tx,
        &request.id,
        &generated.citations,
        &generated.execution_source,
        Some(generated.text.as_str()),
    )
    .await?;
    sqlx::query(
        "UPDATE spaces_knowledge_derivations SET status='completed',completed_at=$1,updated_at=$1 WHERE id=$2",
    )
    .bind(now)
    .bind(&request.id)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled(
            "Grounded document creation was cancelled",
        ));
    }
    tx.commit().await.map_err(db::sql_error)?;
    Ok(data)
}

pub(super) fn apply_document(
    payload: &mut Value,
    title: Option<&str>,
    text: &str,
) -> Result<(), AppError> {
    let text = text.trim();
    if text.is_empty() {
        return Err("Generated Markdown is empty".into());
    }
    let object = payload
        .as_object_mut()
        .ok_or("Pending Markdown data is invalid")?;
    if let Some(title) = title.map(str::trim).filter(|value| !value.is_empty()) {
        object.insert("title".into(), title.into());
    }
    object.insert("text".into(), text.into());
    object.remove("derivationState");
    revision::apply(payload).map(|_| ()).map_err(AppError::from)
}
