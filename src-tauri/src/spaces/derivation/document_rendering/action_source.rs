use serde_json::Value;
use tauri::AppHandle;

use super::action::RenderDocumentRequest;
use crate::{
    foundation::app_error::AppError,
    spaces::{db, knowledge::grounding},
};
use knovum_documents::generation::{document::DocumentSource, input::DocumentInput};

pub(super) struct CarriedGroundedDocument {
    pub(super) citations: Value,
    pub(super) execution_source: Value,
    pub(super) source_markdown: String,
}

pub(super) async fn load_source(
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
            knovum_documents::generation::DocumentFormat::Text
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
