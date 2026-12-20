use crate::spaces::speech_studio::asset_publication::PublicationOwnerKind;

use std::{fs, path::Path};

use sqlx::SqlitePool;

use super::{
    contracts::SpeechSourceSeparationPublication,
    media::{budget_ms, hash_file, workspace},
    repository::{commit_publication, find_publication, load_publication},
    SeparationConfiguration,
};
use crate::spaces::speech_studio::{
    asset_publication, run_execution, video_config::SpeechMediaSource,
};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        db,
        runs::{AttemptClaim, StepOutcome},
    },
};
use knovum_ai::local_runtime::separation::{SeparatedAudio, SeparationTargets};

pub(crate) async fn execute(
    app: &tauri::AppHandle,
    pool: &SqlitePool,
    claim: &AttemptClaim,
) -> Result<StepOutcome, AppError> {
    run_execution::require_authority(pool, claim).await?;
    let space_id = claim.scope.require_space_id()?;
    let config = SeparationConfiguration::from_claim(claim)?;
    if let Some(publication) = find_publication(pool, &claim.run_id).await? {
        return resume_completed(app, claim, space_id, &config.source, publication);
    }
    let mut tx = pool.begin().await.map_err(db::sql_error)?;
    super::media::require_owned_source(&mut tx, space_id, &config.source_node_id, &config.source)
        .await?;
    tx.rollback().await.map_err(db::sql_error)?;
    let source =
        crate::spaces::assets::authorize_spaces_asset(app, Path::new(&config.source.asset_path))?;
    crate::foundation::file_revision::verify_content_revision(
        &source,
        &config.source.source_revision,
    )?;
    let output_directory = crate::spaces::assets::asset_directory(app)?
        .join("speech")
        .join("source-separation");
    let background = output_directory.join(format!("{}-background.wav", claim.run_id));
    let background_part =
        output_directory.join(format!(".{}-background.wav.part", claim.attempt_id));
    let vocals = output_directory.join(format!("{}-vocals.wav", claim.run_id));
    let vocals_part = output_directory.join(format!(".{}-vocals.wav.part", claim.attempt_id));
    let reserved = [
        background.clone(),
        background_part.clone(),
        vocals.clone(),
        vocals_part.clone(),
    ];
    crate::foundation::blocking::run(move || {
        fs::create_dir_all(&output_directory).map_err(|error| error.to_string())?;
        if reserved.iter().any(|path| path.exists()) {
            return Err("Source separation output path is already occupied".to_string());
        }
        Ok(())
    })
    .await?;
    let workspace = workspace(app, &claim.attempt_id)?;
    let separation = execute_inner(
        app,
        claim,
        &config.source,
        &source,
        &workspace,
        SeparationTargets {
            vocals: &vocals_part,
            background: &background_part,
        },
    )
    .await;
    let metadata = match separation {
        Ok(metadata) => metadata,
        Err(error) => {
            discard_staging(&workspace, &[&background_part, &vocals_part]).await;
            return Err(error.into());
        }
    };
    let pending = [
        asset_publication::PendingAsset {
            owner_kind: PublicationOwnerKind::SourceSeparation,
            owner_id: &claim.run_id,
            asset_path: &background,
            part_path: Some(&background_part),
            sha256: &metadata.background.sha256,
        },
        asset_publication::PendingAsset {
            owner_kind: PublicationOwnerKind::SourceSeparation,
            owner_id: &claim.run_id,
            asset_path: &vocals,
            part_path: Some(&vocals_part),
            sha256: &metadata.vocals.sha256,
        },
    ];
    if let Err(error) = asset_publication::stage_batch_for_attempt(pool, claim, &pending).await {
        discard_staging(&workspace, &[&background_part, &vocals_part]).await;
        return Err(error.into());
    }
    // Each rename publishes a full uncompressed WAV.
    let published = [
        (background_part.clone(), background.clone()),
        (vocals_part.clone(), vocals.clone()),
    ];
    if let Err(error) = crate::foundation::blocking::run(move || {
        for (part, output) in &published {
            fs::rename(part, output).map_err(|error| error.to_string())?;
        }
        Ok::<(), String>(())
    })
    .await
    {
        asset_publication::abandon_attempt(app, pool, claim).await?;
        discard_workspace(&workspace).await;
        return Err(error.into());
    }
    let duration_ms = metadata
        .background
        .sample_count
        .checked_mul(1_000)
        .ok_or("Separated background duration overflow")?
        .div_ceil(u64::from(metadata.background.sample_rate));
    let publication_commit = commit_publication(
        pool,
        claim,
        &config.source,
        &background,
        &vocals,
        &metadata,
        duration_ms,
    )
    .await;
    discard_workspace(&workspace).await;
    if let Err(error) = publication_commit {
        asset_publication::abandon_attempt(app, pool, claim).await?;
        return Err(error.into());
    }
    completed(load_publication(pool, &claim.run_id).await?)
}

/// Removing a separation workspace deletes bulk audio. Neither cleanup failure overwrites the
/// failure the caller is already returning.
async fn discard_workspace(workspace: &Path) {
    let workspace = workspace.to_path_buf();
    let _ = crate::foundation::blocking::run(move || {
        let _ = fs::remove_dir_all(&workspace);
        Ok::<(), String>(())
    })
    .await;
}

/// The staged parts accompany their workspace; both are deleted off the async runtime.
async fn discard_staging(workspace: &Path, parts: &[&Path]) {
    let workspace = workspace.to_path_buf();
    let parts = parts
        .iter()
        .map(|path| path.to_path_buf())
        .collect::<Vec<_>>();
    let _ = crate::foundation::blocking::run(move || {
        let _ = fs::remove_dir_all(&workspace);
        for part in &parts {
            let _ = fs::remove_file(part);
        }
        Ok::<(), String>(())
    })
    .await;
}

fn resume_completed(
    app: &tauri::AppHandle,
    claim: &AttemptClaim,
    space_id: &str,
    source: &SpeechMediaSource,
    publication: SpeechSourceSeparationPublication,
) -> Result<StepOutcome, AppError> {
    if !is_publication_for_claim(claim, space_id, source, &publication) {
        return Err("stale_revision: persisted source separation differs from its run".into());
    }
    for stem in [&publication.background, &publication.vocals] {
        let path = crate::spaces::assets::authorize_spaces_asset(app, Path::new(&stem.asset_path))?;
        let expected = stem
            .source_revision
            .strip_prefix("sha256:")
            .ok_or("Persisted source separation revision is invalid")?;
        if hash_file(
            &path,
            &claim.cancellation,
            hash_deadline(source.duration_ms),
        )? != expected
        {
            return Err("stale_revision: persisted source separation track changed".into());
        }
    }
    completed(publication)
}

pub(super) fn is_publication_for_claim(
    claim: &AttemptClaim,
    space_id: &str,
    source: &SpeechMediaSource,
    publication: &SpeechSourceSeparationPublication,
) -> bool {
    publication.space_id == space_id
        && publication.run_id == claim.run_id
        && publication.separation_id == claim.run_id
        && SeparationConfiguration::from_claim(claim).is_ok_and(|config| {
            config.source == *source
                && config.source_node_id == publication.source_node_id
                && config
                    .model
                    .separation_spec()
                    .is_ok_and(|spec| publication.model_spec_id == spec)
        })
        && publication.source == *source
}

fn completed(publication: SpeechSourceSeparationPublication) -> Result<StepOutcome, AppError> {
    Ok(StepOutcome::Completed {
        output: serde_json::to_value(publication).map_err(db::json_error)?,
        selected_branch: None,
    })
}

async fn execute_inner(
    app: &tauri::AppHandle,
    claim: &AttemptClaim,
    source: &SpeechMediaSource,
    path: &Path,
    workspace: &Path,
    targets: SeparationTargets<'_>,
) -> Result<SeparatedAudio, String> {
    super::engine::separate(super::engine::Separation {
        app,
        model: SeparationConfiguration::from_claim(claim)?.model,
        path,
        source,
        requester: super::engine::Requester {
            request_id: &claim.run_id,
            owner_kind: "speech_source_separation",
            owner_id: &claim.run_id,
            attempt_id: &claim.attempt_id,
            attempt_epoch: u64::try_from(claim.execution_epoch)
                .map_err(|_| "Source separation execution epoch is invalid")?,
        },
        workspace,
        targets,
        cancellation: &claim.cancellation,
    })
    .await
}

/// Hashing the staged audio is local I/O, so it shares the separation budget, started where the
/// read begins rather than at an absolute instant decided earlier.
fn hash_deadline(duration_ms: u64) -> std::time::Instant {
    std::time::Instant::now() + std::time::Duration::from_millis(budget_ms(duration_ms))
}
