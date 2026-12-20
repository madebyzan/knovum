use knovum_foundation_core::app_paths::AppPaths;
use std::{path::PathBuf, sync::Arc};
use tokio_util::sync::CancellationToken;

use knovum_local_resources::preparation_progress::ResourcePreparationProgress;
use knovum_local_resources::tools;

pub struct AcquisitionTools {
    pub yt_dlp: PathBuf,
    pub deno: PathBuf,
    pub ffmpeg: PathBuf,
}

pub async fn prepare_required_for_job(
    paths: Arc<dyn AppPaths>,
    job_id: &str,
    title: &str,
    business_cancellation: &CancellationToken,
    progress: &mut impl FnMut(ResourcePreparationProgress),
) -> Result<AcquisitionTools, String> {
    let ffmpeg =
        tools::resolve_ffmpeg(paths.as_ref())?.ok_or("The bundled FFmpeg tool is unavailable")?;
    let prepared = tools::prepare_media_import_tools_for_job(
        paths,
        job_id,
        title,
        business_cancellation,
        progress,
    )
    .await?;
    Ok(AcquisitionTools {
        yt_dlp: prepared.yt_dlp,
        deno: prepared.deno,
        ffmpeg,
    })
}
