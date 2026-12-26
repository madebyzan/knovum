mod output;

use std::time::{Duration, Instant};
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{
        GeneratedVideo, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus,
    },
    transport::SecurityContext,
};
use knovum_foundation::app_error::{AppError, AppResult};

pub async fn materialize(
    adapter: &dyn VideoGenerationCapability,
    ctx: &SecurityContext,
    req: &VideoGenerationInput,
    cancellation: &CancellationToken,
    stage: VideoGenerationStageCallback<'_>,
) -> AppResult<GeneratedVideo> {
    stage("submittingVideo").map_err(AppError::invalid)?;
    let submission = tokio::select! {
        biased;
        _ = cancellation.cancelled() => return Err(AppError::cancelled("Video generation cancelled by user")),
        submission = adapter.submit(ctx, req) => submission?,
    };
    let operation_id = submission.operation_id;
    stage("videoGenerationSubmitted").map_err(AppError::invalid)?;

    let mut interval = Duration::from_secs(5);
    let max_interval = Duration::from_secs(30);
    let started_at = Instant::now();
    let max_duration = Duration::from_secs(3600);
    let mut consecutive_poll_errors: u8 = 0;
    const MAX_CONSECUTIVE_POLL_ERRORS: u8 = 4;

    loop {
        if cancellation.is_cancelled() {
            return Err(AppError::cancelled("Video generation cancelled by user"));
        }
        if started_at.elapsed() >= max_duration {
            return Err(AppError::new(
                knovum_foundation::app_error::AppErrorCode::ProviderRequestFailed,
                format!("Video generation timed out after 60 minutes (operation: {operation_id})"),
            ));
        }

        tokio::select! {
            _ = cancellation.cancelled() => {
                return Err(AppError::cancelled("Video generation cancelled by user"));
            }
            _ = tokio::time::sleep(interval) => {}
        }

        if interval < max_interval {
            interval = (interval + Duration::from_secs(5)).min(max_interval);
        }

        stage("generatingVideo").map_err(AppError::invalid)?;

        let status_result = tokio::select! {
            biased;
            _ = cancellation.cancelled() => return Err(AppError::cancelled("Video generation cancelled by user")),
            status = adapter.status(ctx, &operation_id) => status,
        };
        let generation_status = match status_result {
            Ok(status) => {
                consecutive_poll_errors = 0;
                status
            }
            Err(error)
                if error.code
                    == knovum_foundation::app_error::AppErrorCode::ProviderRequestFailed
                    && consecutive_poll_errors < MAX_CONSECUTIVE_POLL_ERRORS =>
            {
                consecutive_poll_errors += 1;
                log::warn!(
                    "Transient video status poll failure ({consecutive_poll_errors}/{MAX_CONSECUTIVE_POLL_ERRORS}) for {operation_id}: {error}"
                );
                continue;
            }
            Err(error) => return Err(error),
        };
        match generation_status {
            VideoGenerationStatus::Succeeded { video_url } => {
                stage("downloadingVideo").map_err(AppError::invalid)?;
                let video_bytes =
                    output::materialize(adapter, ctx, &video_url, cancellation).await?;

                return Ok(GeneratedVideo {
                    bytes: video_bytes,
                    provider: submission.provider,
                    model: submission.model,
                    operation_id,
                });
            }
            VideoGenerationStatus::Failed { error_message } => {
                return Err(AppError::new(
                    knovum_foundation::app_error::AppErrorCode::ProviderRequestFailed,
                    error_message,
                ));
            }
            VideoGenerationStatus::Pending { .. } | VideoGenerationStatus::Processing { .. } => {
                continue;
            }
        }
    }
}
