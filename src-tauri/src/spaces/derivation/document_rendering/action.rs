use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{ipc::Channel, AppHandle};
use tokio_util::sync::CancellationToken;

use super::{apply_rendered_file, render_to_managed_file};
use crate::{
    documents::generation::{document::DocumentSource, input::DocumentInput},
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::RenderDocumentFormat,
        assets, db,
        derivation::{
            action_execution::ExecutionAuthority,
            failure, inputs as derivation_inputs,
            source_inputs::{self, SourceInput},
            stage,
        },
        knowledge::grounding,
    },
};

const ENGINE_ID: &str = "knovum-document-renderer:1";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RenderDocumentRequest {
    pub(crate) id: String,
    pub(crate) space_id: String,
    pub(crate) output_node_id: String,
    pub(crate) inputs: Vec<SourceInput>,
    pub(crate) format: RenderDocumentFormat,
    #[serde(default)]
    pub(crate) title: Option<String>,
    #[serde(default)]
    pub(crate) markdown: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RenderedDocumentOutput {
    pub(crate) node_id: String,
    pub(crate) format: RenderDocumentFormat,
    pub(crate) file_name: String,
    pub(crate) data: Value,
}

pub(crate) async fn render_for_action(
    authority: ExecutionAuthority,
    app: AppHandle,
    request: RenderDocumentRequest,
    stages: Channel<String>,
    cancellation: &CancellationToken,
) -> Result<RenderedDocumentOutput, AppError> {
    validate_request(&request)?;
    authority.require_active(db::pool(&app).await?).await?;
    if let Err(error) = start_derivation(&app, &request, &authority).await {
        let settlement = failure::fail_pending(&app, &request.output_node_id).await;
        return Err(failure::with_settlement(error, settlement));
    }
    match execute(&app, &request, &authority, &stages, cancellation).await {
        Ok(output) => Ok(output),
        Err(error) => {
            let settlement = failure::fail_message(&app, &request.id, &error.message).await;
            Err(failure::with_settlement(error, settlement))
        }
    }
}

pub(super) fn validate_request(request: &RenderDocumentRequest) -> Result<(), AppError> {
    if request.id.trim().is_empty()
        || request.space_id.trim().is_empty()
        || request.output_node_id.trim().is_empty()
    {
        return Err(AppError::invalid("render-document request is incomplete"));
    }
    match (request.markdown.as_deref(), request.inputs.len()) {
        (Some(markdown), 0) => {
            if markdown.trim().is_empty() {
                return Err(AppError::invalid(
                    "render-document markdown must not be empty",
                ));
            }
            if request.title.as_deref().is_none_or(|t| t.trim().is_empty()) {
                return Err(AppError::invalid(
                    "render-document requires title when rendering inline markdown",
                ));
            }
            Ok(())
        }
        (None, 1) => Ok(()),
        (Some(_), _) => Err(AppError::invalid(
            "render-document accepts either inline markdown or one input node, not both",
        )),
        (None, 0) => Err(AppError::invalid(
            "render-document requires either one input node or inline markdown",
        )),
        (None, _) => Err(AppError::invalid(
            "render-document renders one source node at a time",
        )),
    }
}

async fn start_derivation(
    app: &AppHandle,
    request: &RenderDocumentRequest,
    authority: &ExecutionAuthority,
) -> Result<(), AppError> {
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    if !request.inputs.is_empty() {
        source_inputs::pin_for_output(
            &mut tx,
            &request.space_id,
            &request.output_node_id,
            &request.inputs,
        )
        .await?;
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    sqlx::query(
        "INSERT INTO spaces_knowledge_derivations(
            id,space_id,output_node_id,action_kind,action_version,engine,status,created_at,updated_at
         ) VALUES($1,$2,$3,'render-document',1,$4,'running',$5,$5)",
    )
    .bind(&request.id)
    .bind(&request.space_id)
    .bind(&request.output_node_id)
    .bind(ENGINE_ID)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    if !request.inputs.is_empty() {
        derivation_inputs::insert(
            &mut tx,
            &request.id,
            &source_inputs::records(&request.inputs),
        )
        .await?;
    }
    tx.commit().await.map_err(db::sql_error)?;
    Ok(())
}

async fn execute(
    app: &AppHandle,
    request: &RenderDocumentRequest,
    authority: &ExecutionAuthority,
    stages: &Channel<String>,
    cancellation: &CancellationToken,
) -> Result<RenderedDocumentOutput, AppError> {
    stage(stages, "rendering")?;
    let pool = db::pool(app).await?;
    let pending_raw: String = sqlx::query_scalar(
        "SELECT data FROM spaces_nodes WHERE space_id=$1 AND id=$2 AND deleted_at IS NULL",
    )
    .bind(&request.space_id)
    .bind(&request.output_node_id)
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?
    .ok_or(crate::spaces::derivation::pending_output::OUTPUT_DELETED)?;
    let pending: Value = serde_json::from_str(&pending_raw).map_err(db::json_error)?;
    let asset_path = pending
        .get("assetPath")
        .and_then(Value::as_str)
        .filter(|path| !path.trim().is_empty())
        .map(PathBuf::from)
        .ok_or("Pending rendered file has no reserved assetPath")?;

    let (title, input, grounded) = load_source(app, request).await?;
    let rendered =
        render_to_managed_file(app, asset_path, title, request.format, input, cancellation).await?;

    let commit = settle(
        app,
        request,
        authority,
        &rendered,
        grounded.as_ref(),
        cancellation,
    )
    .await;
    if commit.is_err() {
        let app = app.clone();
        let path = rendered.asset_path.clone();
        let _ =
            crate::foundation::blocking::run(move || assets::files::remove_asset(&app, path)).await;
    }
    let data = commit?;
    Ok(RenderedDocumentOutput {
        node_id: request.output_node_id.clone(),
        format: request.format,
        file_name: rendered.file_name,
        data,
    })
}

struct CarriedGroundedDocument {
    citations: Value,
    execution_source: Value,
    source_markdown: String,
}

async fn load_source(
    app: &AppHandle,
    request: &RenderDocumentRequest,
) -> Result<(String, DocumentInput, Option<CarriedGroundedDocument>), AppError> {
    if let Some(raw_markdown) = request.markdown.as_deref() {
        let title = request
            .title
            .as_deref()
            .map(str::trim)
            .filter(|t| !t.is_empty())
            .ok_or("render-document requires title when rendering inline markdown")?
            .to_owned();
        let cleaned = grounding::prompt::strip_citation_markers(raw_markdown);
        let doc_format = request.format.document_format();
        let images = if matches!(
            doc_format,
            crate::documents::generation::DocumentFormat::Text
        ) {
            vec![]
        } else {
            let app_clone = app.clone();
            let text_clone = cleaned.clone();
            crate::foundation::blocking::run(move || {
                crate::spaces::export::document::load_images(
                    &app_clone,
                    &serde_json::json!({}),
                    Some(&text_clone),
                )
            })
            .await?
        };
        return Ok((
            title.clone(),
            DocumentInput::Markdown(DocumentSource {
                title,
                markdown: cleaned,
                inline_citations: false,
                images,
                rendered_images: vec![],
            }),
            None,
        ));
    }

    let source_id = &request.inputs[0].node_id;
    let pool = db::pool(app).await?;
    let encoded: String = sqlx::query_scalar(
        "SELECT data FROM spaces_nodes WHERE space_id=$1 AND id=$2 AND deleted_at IS NULL",
    )
    .bind(&request.space_id)
    .bind(source_id)
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?
    .ok_or("Source node for render-document no longer exists")?;
    let mut payload: Value = serde_json::from_str(&encoded).map_err(db::json_error)?;
    let title = request
        .title
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
        .or_else(|| {
            payload
                .get("title")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_owned)
        })
        .ok_or("Source node has no title")?;
    if let Some(object) = payload.as_object_mut() {
        object.insert("title".into(), title.clone().into());
    }
    let input = crate::spaces::export::document::load_workspace_input(
        app,
        source_id,
        &payload,
        request.format.document_format(),
    )
    .await?;
    let carried = if matches!(
        &input,
        DocumentInput::Markdown(DocumentSource {
            inline_citations: true,
            ..
        })
    ) {
        let source_markdown = payload
            .get("text")
            .and_then(Value::as_str)
            .map(str::to_owned);
        match (
            crate::spaces::export::document::citations::load_grounded_source(pool, source_id)
                .await?,
            source_markdown,
        ) {
            (Some(grounded), Some(source_markdown)) => Some(CarriedGroundedDocument {
                citations: grounded.citations,
                execution_source: grounded.execution_source,
                source_markdown,
            }),
            _ => None,
        }
    } else {
        None
    };
    Ok((title, input, carried))
}

async fn settle(
    app: &AppHandle,
    request: &RenderDocumentRequest,
    authority: &ExecutionAuthority,
    rendered: &super::RenderedDocumentAsset,
    grounded: Option<&CarriedGroundedDocument>,
    cancellation: &CancellationToken,
) -> Result<Value, AppError> {
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    let data_raw: String = sqlx::query_scalar(
        "SELECT n.data FROM spaces_knowledge_derivations d \
         JOIN spaces_nodes n ON n.id=d.output_node_id \
         WHERE d.id=$1 AND d.status='running'",
    )
    .bind(&request.id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db::sql_error)?
    .ok_or("Document rendering derivation is no longer running")?;
    if !request.inputs.is_empty() {
        source_inputs::pin(&mut tx, &request.space_id, &request.inputs).await?;
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    let mut data: Value = serde_json::from_str(&data_raw).map_err(db::json_error)?;
    apply_rendered_file(&mut data, rendered, now)?;
    crate::spaces::knowledge::validation::validate_node(&mut tx, &request.space_id, "file", &data)
        .await?;
    crate::spaces::derivation::persist_output_node(&mut tx, &request.output_node_id, &data, now)
        .await?;
    if let Some(grounded) = grounded {
        sqlx::query(
            "INSERT INTO spaces_grounded_documents(derivation_id,citations,execution_source,source_markdown) \
             VALUES($1,$2,$3,$4)",
        )
        .bind(&request.id)
        .bind(sqlx::types::Json(&grounded.citations))
        .bind(sqlx::types::Json(&grounded.execution_source))
        .bind(&grounded.source_markdown)
        .execute(&mut *tx)
        .await
        .map_err(db::sql_error)?;
    }
    sqlx::query(
        "UPDATE spaces_knowledge_derivations SET status='completed',completed_at=$1,updated_at=$1 WHERE id=$2",
    )
    .bind(now)
    .bind(&request.id)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("Document rendering was cancelled"));
    }
    tx.commit().await.map_err(db::sql_error)?;
    Ok(data)
}
