mod acquisition;
mod contracts;
mod jobs;
mod publish;

use crate::foundation::app_error::AppError;
pub(crate) use contracts::ImportedMedia;
use knovum_media::media::acquisition::contracts::{AcquisitionProgress, MediaKind};

pub(crate) fn cleanup_stale_workspaces(app: &tauri::AppHandle) -> Result<(), String> {
    acquisition::cleanup_stale(app)
}

pub(super) fn reserve_maintenance(
) -> Result<crate::foundation::job_registry::JobAdmissionReservation, String> {
    jobs::reserve_maintenance()
}

/// Names the asset a media import will publish into, before it starts.
///
/// The canvas reserves its node from this, so arriving media is ordinary canvas content from the
/// moment the link is dropped: it can be moved, selected and left alone while it finishes.
#[tauri::command]
pub fn allocate_media_import_asset(
    app: tauri::AppHandle,
    job_id: String,
    kind: MediaKind,
) -> Result<String, AppError> {
    let id = acquisition::parse_job_id(&job_id)?;
    Ok(
        publish::reserved_asset(&crate::spaces::assets::asset_directory(&app)?, id, kind)
            .to_string_lossy()
            .into_owned(),
    )
}

#[tauri::command]
pub async fn import_media_from_url(
    app: tauri::AppHandle,
    job_id: String,
    resource_title: String,
    kind: MediaKind,
    url: String,
    on_progress: tauri::ipc::Channel<AcquisitionProgress>,
) -> Result<Option<ImportedMedia>, AppError> {
    import_media_from_url_impl(app, job_id, resource_title, kind, url, on_progress).await
}

async fn import_media_from_url_impl(
    app: tauri::AppHandle,
    job_id: String,
    resource_title: String,
    kind: MediaKind,
    url: String,
    on_progress: tauri::ipc::Channel<AcquisitionProgress>,
) -> Result<Option<ImportedMedia>, AppError> {
    acquisition::validate_source_url(&url)?;
    let execution_id = acquisition::parse_job_id(&job_id)?;
    let (cancellation, _lease) = jobs::acquire(job_id.clone())?;
    let resource_job_id = format!("resource:{job_id}");
    let tools = knovum_media::media::acquisition::tools::prepare_required_for_job(
        crate::foundation::tauri_paths::OwnedTauriAppPaths::shared(&app),
        &resource_job_id,
        &resource_title,
        &cancellation,
        &mut |progress| {
            observe(
                &on_progress,
                AcquisitionProgress {
                    stage: "preparing",
                    downloaded_bytes: progress.downloaded,
                    total_bytes: progress.total,
                    processed_ms: None,
                    duration_ms: None,
                },
            );
        },
    )
    .await
    .map_err(media_preparation_error)?;
    observe(
        &on_progress,
        AcquisitionProgress {
            stage: "resolving",
            downloaded_bytes: 0,
            total_bytes: None,
            processed_ms: None,
            duration_ms: None,
        },
    );
    crate::foundation::blocking::run(move || {
        let _job = _lease;
        acquisition::run(
            &app,
            execution_id,
            kind,
            url,
            tools,
            &on_progress,
            &cancellation,
        )
    })
    .await
    .map_err(media_acquisition_error)
}

fn media_preparation_error(error: String) -> AppError {
    if error == knovum_local_resources::model_preparation::RESOURCE_PREPARATION_CANCELLED {
        return AppError::new(
            crate::foundation::app_error::AppErrorCode::MediaAcquisitionCancelled,
            format!(
                "{}: Media import was cancelled",
                knovum_media::media::acquisition::yt_dlp::ACQUISITION_CANCELLED
            ),
        );
    }
    error.into()
}

fn media_acquisition_error(error: String) -> AppError {
    if error == knovum_media::media::acquisition::yt_dlp::ACQUISITION_CANCELLED {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::MediaAcquisitionCancelled,
            error,
        )
    } else {
        error.into()
    }
}

fn observe(channel: &tauri::ipc::Channel<AcquisitionProgress>, progress: AcquisitionProgress) {
    if let Err(error) = channel.send(progress) {
        log::debug!("media import progress observer disconnected: {error}");
    }
}

#[tauri::command]
pub fn cancel_media_import(job_id: String) -> Result<(), AppError> {
    Ok((jobs::cancel(&job_id))?)
}

#[cfg(test)]
mod tests;
