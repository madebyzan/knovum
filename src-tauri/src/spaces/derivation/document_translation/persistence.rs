use std::path::PathBuf;

use serde_json::Value;
use sqlx::{Sqlite, SqliteExecutor, Transaction};
use tauri::{ipc::Channel, AppHandle};
use tokio_util::sync::CancellationToken;

use super::{engine, TranslateDocumentRequest, TranslatedDocumentOutput};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::RenderDocumentFormat,
        assets, db,
        derivation::{
            contracts::ExecutionAuthority, document_rendering, grounded_document, inputs,
            persist_output_node, source_inputs, stage,
        },
        knowledge::{grounding, revision, validation},
    },
};
use knovum_ai::contracts::ExecutionSource;
use knovum_documents::generation::{document::DocumentSource, input::DocumentInput};

pub(super) struct CompletionContext<'a> {
    pub(super) app: &'a AppHandle,
    pub(super) request: &'a TranslateDocumentRequest,
    pub(super) output_format: Option<RenderDocumentFormat>,
    pub(super) inherited_citations: &'a Value,
    pub(super) authority: &'a ExecutionAuthority,
    pub(super) stages: &'a Channel<String>,
    pub(super) cancellation: &'a CancellationToken,
}

pub(super) async fn start_derivation(
    app: &AppHandle,
    request: &TranslateDocumentRequest,
    authority: &ExecutionAuthority,
) -> Result<(), String> {
    if request.id.trim().is_empty()
        || request.space_id.trim().is_empty()
        || request.output_node_id.trim().is_empty()
    {
        return Err("Document translation request is invalid".into());
    }
    source_inputs::require_led(&request.inputs)?;
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    source_inputs::pin_for_output(
        &mut tx,
        &request.space_id,
        &request.output_node_id,
        &request.inputs,
    )
    .await?;
    let now = crate::foundation::clock::unix_time_millis()?;
    sqlx::query(
        "INSERT INTO spaces_knowledge_derivations(id,space_id,output_node_id,action_kind,action_version,engine,status,created_at,updated_at) \
         VALUES($1,$2,$3,'translate-document',1,'knovum-translation-ai:1','running',$4,$4)",
    )
    .bind(&request.id)
    .bind(&request.space_id)
    .bind(&request.output_node_id)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    inputs::insert(
        &mut tx,
        &request.id,
        &source_inputs::records(&request.inputs),
    )
    .await?;
    tx.commit().await.map_err(db::sql_error)
}

pub(super) async fn complete_derivation(
    ctx: CompletionContext<'_>,
    translated: engine::TranslatedDocument,
) -> Result<TranslatedDocumentOutput, AppError> {
    if let Some(format) = ctx.output_format {
        return complete_rendered(&ctx, translated, format).await;
    }
    complete_markdown(&ctx, translated).await
}

async fn complete_markdown(
    ctx: &CompletionContext<'_>,
    translated: engine::TranslatedDocument,
) -> Result<TranslatedDocumentOutput, AppError> {
    let pool = db::pool(ctx.app).await?;
    let mut tx = db::begin_write(pool).await?;
    ctx.authority.require_active(&mut *tx).await?;
    let mut payload = load_running_output_payload(&mut *tx, &ctx.request.id).await?;
    let (cleaned_markdown, has_citations) = grounding::prompt::retain_valid_citations(
        translated.markdown.trim(),
        ctx.inherited_citations,
    );
    let object = payload
        .as_object_mut()
        .ok_or("Pending Markdown payload is invalid")?;
    object.insert("title".into(), translated.title.as_str().into());
    object.insert("text".into(), cleaned_markdown.into());
    object.remove("derivationState");
    revision::apply(&mut payload).map_err(AppError::from)?;
    let now = crate::foundation::clock::unix_time_millis()?;
    settle_grounded_output(
        &mut tx,
        ctx,
        SettledOutput {
            node_kind: "markdown",
            payload: &payload,
            has_citations,
            markdown_source: None,
            execution_source: &translated.execution_source,
            now,
        },
    )
    .await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(build_output(ctx.request, payload, translated))
}

async fn complete_rendered(
    ctx: &CompletionContext<'_>,
    translated: engine::TranslatedDocument,
    format: RenderDocumentFormat,
) -> Result<TranslatedDocumentOutput, AppError> {
    stage(ctx.stages, "rendering")?;
    let pool = db::pool(ctx.app).await?;
    let pending = load_running_output_payload(pool, &ctx.request.id).await?;
    let asset_path = pending
        .get("assetPath")
        .and_then(Value::as_str)
        .filter(|path| !path.trim().is_empty())
        .map(PathBuf::from)
        .ok_or("Pending translated file has no reserved assetPath")?;
    let (workspace_markdown, has_citations) =
        grounding::prompt::retain_valid_citations(&translated.markdown, ctx.inherited_citations);
    let input = DocumentInput::Markdown(DocumentSource {
        title: translated.title.clone(),
        markdown: workspace_markdown.clone(),
        inline_citations: has_citations,
        images: vec![],
        rendered_images: vec![],
    });
    let rendered = document_rendering::render_to_managed_file(
        ctx.app,
        asset_path,
        translated.title.clone(),
        format,
        input,
        ctx.cancellation,
    )
    .await?;

    let mut tx = db::begin_write(pool).await?;
    let settled = async {
        ctx.authority.require_active(&mut *tx).await?;
        let now = crate::foundation::clock::unix_time_millis()?;
        let mut payload = pending;
        document_rendering::apply_rendered_file(&mut payload, &rendered, now)?;
        settle_grounded_output(
            &mut tx,
            ctx,
            SettledOutput {
                node_kind: "file",
                payload: &payload,
                has_citations,
                markdown_source: Some(workspace_markdown.as_str()),
                execution_source: &translated.execution_source,
                now,
            },
        )
        .await?;
        tx.commit().await.map_err(db::sql_error)?;
        Ok::<Value, AppError>(payload)
    }
    .await;

    match settled {
        Ok(payload) => Ok(build_output(ctx.request, payload, translated)),
        Err(error) => {
            let app_clone = ctx.app.clone();
            let path = rendered.asset_path.clone();
            let _ = crate::foundation::blocking::run(move || {
                assets::files::remove_asset(&app_clone, path)
            })
            .await;
            Err(error)
        }
    }
}

async fn load_running_output_payload<'e, E>(
    executor: E,
    derivation_id: &str,
) -> Result<Value, AppError>
where
    E: SqliteExecutor<'e>,
{
    let raw: String = sqlx::query_scalar(
        "SELECT n.data FROM spaces_knowledge_derivations d \
         JOIN spaces_nodes n ON n.id=d.output_node_id \
         WHERE d.id=$1 AND d.status='running'",
    )
    .bind(derivation_id)
    .fetch_optional(executor)
    .await
    .map_err(db::sql_error)?
    .ok_or("Document translation derivation is no longer running")?;
    serde_json::from_str(&raw).map_err(|error| db::json_error(error).into())
}

struct SettledOutput<'a> {
    node_kind: &'a str,
    payload: &'a Value,
    has_citations: bool,
    markdown_source: Option<&'a str>,
    execution_source: &'a ExecutionSource,
    now: i64,
}

async fn settle_grounded_output(
    tx: &mut Transaction<'_, Sqlite>,
    ctx: &CompletionContext<'_>,
    settled: SettledOutput<'_>,
) -> Result<(), AppError> {
    source_inputs::pin(tx, &ctx.request.space_id, &ctx.request.inputs).await?;
    validation::validate_node(
        tx,
        &ctx.request.space_id,
        settled.node_kind,
        settled.payload,
    )
    .await?;
    persist_output_node(
        tx,
        &ctx.request.output_node_id,
        settled.payload,
        settled.now,
    )
    .await?;
    let empty_citations = Value::Array(vec![]);
    let stored_citations = if settled.has_citations {
        ctx.inherited_citations
    } else {
        &empty_citations
    };
    grounded_document::persistence::insert_grounded_row(
        tx,
        &ctx.request.id,
        stored_citations,
        settled.execution_source,
        settled.markdown_source,
    )
    .await?;
    sqlx::query(
        "UPDATE spaces_knowledge_derivations SET status='completed',completed_at=$1,updated_at=$1 WHERE id=$2",
    )
    .bind(settled.now)
    .bind(&ctx.request.id)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    if ctx.cancellation.is_cancelled() {
        return Err(AppError::cancelled("Document translation was cancelled"));
    }
    Ok(())
}

fn build_output(
    request: &TranslateDocumentRequest,
    payload: Value,
    translated: engine::TranslatedDocument,
) -> TranslatedDocumentOutput {
    TranslatedDocumentOutput {
        node_id: request.output_node_id.clone(),
        data: payload,
        detected_source_language: translated.detected_source_language,
        warnings: translated.warnings,
    }
}
