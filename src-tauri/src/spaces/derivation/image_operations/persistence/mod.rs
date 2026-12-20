use std::path::Path;

use serde_json::Value;
use tauri::AppHandle;

use super::{contracts::DeriveImageRequest, output::CanonicalImage, output_file, validation};
use crate::foundation::app_error::AppError;
use crate::spaces::{
    db,
    derivation::{inputs, pending_output, source_validation, CompletedDerivationOutput},
    knowledge::revision,
};

pub async fn start(
    app: &AppHandle,
    request: &DeriveImageRequest,
    engine: &str,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
) -> Result<(), AppError> {
    validation::request(request)?;
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    crate::spaces::knowledge::validation::validate_same_space_node(
        &mut tx,
        &request.space_id,
        &request.source_node_id,
        &request.output_node_id,
    )
    .await?;
    let source_kind: Option<String> = sqlx::query_scalar(
        "SELECT kind FROM spaces_nodes WHERE id=$1 AND space_id=$2 AND deleted_at IS NULL",
    )
    .bind(&request.source_node_id)
    .bind(&request.space_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    if source_kind.as_deref() != Some("image") {
        return Err("Image operation source is unavailable".into());
    }
    source_validation::validate(
        &mut tx,
        &request.space_id,
        &request.source_node_id,
        &request.source_revision,
        crate::spaces::knowledge::input_revision::RevisionBasis::Asset,
    )
    .await?;
    let source_path = validation::source_edit(&mut tx, request).await?;
    let output: String = sqlx::query_scalar("SELECT data FROM spaces_nodes WHERE id=$1 AND space_id=$2 AND kind='image' AND deleted_at IS NULL")
        .bind(&request.output_node_id).bind(&request.space_id).fetch_optional(&mut *tx).await.map_err(db::sql_error)?
        .ok_or("Image operation output node is unavailable")?;
    let output: Value = serde_json::from_str(&output).map_err(db::json_error)?;
    pending_output::validate_separate_asset(&output, &source_path)?;
    let now = crate::foundation::clock::unix_time_millis()?;
    sqlx::query("INSERT INTO spaces_knowledge_derivations(id,space_id,output_node_id,action_kind,action_version,engine,status,created_at,updated_at) VALUES($1,$2,$3,$4,1,$5,'running',$6,$6)")
        .bind(&request.id).bind(&request.space_id).bind(&request.output_node_id)
        .bind(request.operation.action().kind())
        .bind(engine)
        .bind(now).execute(&mut *tx).await.map_err(db::sql_error)?;
    inputs::insert(
        &mut tx,
        &request.id,
        &[inputs::DerivationInput {
            node_id: &request.source_node_id,
            role: "primary",
            source_revision: &request.source_revision,
            revision_basis: crate::spaces::knowledge::input_revision::RevisionBasis::Rendered,
        }],
    )
    .await?;
    tx.commit()
        .await
        .map_err(db::sql_error)
        .map_err(AppError::from)
}

pub async fn complete(
    app: &AppHandle,
    request: &DeriveImageRequest,
    image: CanonicalImage,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<CompletedDerivationOutput, AppError> {
    let pool = db::pool(app).await?;
    let path = output_file::write(app, &image.png).await?;
    let completed =
        complete_persistence(pool, request, &image, &path, authority, cancellation).await;
    if completed.is_err() {
        let _ = tokio::fs::remove_file(&path).await;
    }
    completed
}

async fn complete_persistence(
    pool: &sqlx::SqlitePool,
    request: &DeriveImageRequest,
    image: &CanonicalImage,
    path: &Path,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<CompletedDerivationOutput, AppError> {
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    source_validation::validate(
        &mut tx,
        &request.space_id,
        &request.source_node_id,
        &request.source_revision,
        crate::spaces::knowledge::input_revision::RevisionBasis::Asset,
    )
    .await?;
    validation::source_edit(&mut tx, request).await?;
    let source: String = sqlx::query_scalar(
        "SELECT data FROM spaces_nodes WHERE id=$1 AND space_id=$2 AND deleted_at IS NULL",
    )
    .bind(&request.source_node_id)
    .bind(&request.space_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    let source: Value = serde_json::from_str(&source).map_err(db::json_error)?;
    let encoded: String = sqlx::query_scalar("SELECT n.data FROM spaces_knowledge_derivations d JOIN spaces_nodes n ON n.id=d.output_node_id AND n.space_id=d.space_id WHERE d.id=$1 AND d.status='running' AND n.kind='image' AND n.deleted_at IS NULL")
        .bind(&request.id).fetch_optional(&mut *tx).await.map_err(db::sql_error)?
        .ok_or("Image operation is no longer running")?;
    let mut data: Value = serde_json::from_str(&encoded)
        .map_err(db::json_error)
        .map_err(AppError::from)?;
    pending_output::validate_unpublished_asset(&data)?;
    persist(&mut tx, request, &mut data, &source, image, path).await?;
    if cancellation.is_cancelled() {
        return Err("Image operation was cancelled".into());
    }
    tx.commit()
        .await
        .map_err(db::sql_error)
        .map_err(AppError::from)?;
    Ok(CompletedDerivationOutput {
        node_id: request.output_node_id.clone(),
        data,
    })
}

async fn persist(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    request: &DeriveImageRequest,
    payload: &mut Value,
    source: &Value,
    image: &CanonicalImage,
    path: &Path,
) -> Result<(), AppError> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let asset_path = path.to_string_lossy();
    let object = payload
        .as_object_mut()
        .ok_or("Image operation node data is invalid")?;
    crate::spaces::assets::published_asset::PublishedAsset {
        path: &asset_path,
        revision: image.digest.clone(),
        size_bytes: Some(image.png.len() as u64),
        // An image is its own cover; the canvas renders the file itself.
        cover: None,
    }
    .settle_onto(object, now)?;
    object.insert("intrinsicWidth".into(), image.width.into());
    object.insert("intrinsicHeight".into(), image.height.into());
    if matches!(
        request.operation,
        super::contracts::ImageOperation::GenerateDepth
    ) {
        let super::contracts::ImageExecutionTarget::Local { spec_id, .. } = &request.execution
        else {
            return Err("Depth requires a local model".into());
        };
        object.insert(
            "imageDepth".into(),
            serde_json::json!({"encoding":"relative-inverse-depth-u16-v1","modelSpecId":spec_id}),
        );
    }
    derived_output_for_action(request.operation.action()).inherit(payload, source)?;
    revision::apply(payload)?;
    crate::spaces::knowledge::validation::validate_node(tx, &request.space_id, "image", payload)
        .await?;
    crate::spaces::derivation::persist_output_node(tx, &request.output_node_id, payload, now)
        .await?;
    sqlx::query("UPDATE spaces_knowledge_derivations SET status='completed',completed_at=$1,updated_at=$1 WHERE id=$2 AND status='running'")
        .bind(now).bind(&request.id).execute(&mut **tx).await.map_err(db::sql_error)?;
    sqlx::query("UPDATE spaces SET updated_at=$1 WHERE id=$2")
        .bind(now)
        .bind(&request.space_id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    Ok(())
}

pub(crate) const fn derived_output_for_action(
    action: super::contracts::ImageAction,
) -> crate::spaces::derivation::inheritance::DerivedOutput {
    use super::contracts::ImageAction;
    use crate::spaces::derivation::inheritance::DerivedOutput;
    match action {
        ImageAction::Upscale => DerivedOutput::UpscaledImage,
        ImageAction::RemoveBackground => DerivedOutput::BackgroundRemovedImage,
        ImageAction::ExtractSelection => DerivedOutput::ExtractedObject,
        ImageAction::GenerateDepth => DerivedOutput::DepthMap,
        ImageAction::GenerateAngle => DerivedOutput::NewView,
        ImageAction::RemoveObject => DerivedOutput::ObjectRemovedImage,
    }
}

#[cfg(test)]
mod tests;
