pub(crate) mod commands;
pub(crate) mod creation;
pub(crate) mod preview;
pub(crate) mod profiles;
pub(crate) mod reference_preparation;

use std::path::PathBuf;

use crate::spaces::{assets, db};

pub(crate) async fn authorize_speech_output_asset(
    app: &tauri::AppHandle,
    project_id: &str,
    revision_id: &str,
) -> Result<(PathBuf, String), String> {
    let (source, sha256): (String, String) = sqlx::query_as(
        "SELECT r.output_asset_path,r.output_sha256 FROM spaces_speech_project_revisions r \
         JOIN spaces_speech_projects p ON p.id=r.project_id \
         WHERE p.id=? AND r.id=? AND r.output_asset_path IS NOT NULL",
    )
    .bind(project_id)
    .bind(revision_id)
    .fetch_optional(db::pool(app).await?)
    .await
    .map_err(db::sql_error)?
    .ok_or("Generate a complete project output before checking its audio")?;
    let source = assets::authorize_spaces_asset(app, std::path::Path::new(&source))?;
    Ok((source, sha256))
}
