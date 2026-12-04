//! Reference media reaches an API in the form that API takes.
//!
//! An adapter declares the forms it accepts, most preferred first, and this
//! resolves the first one it can actually produce. Keeping that here means no
//! adapter re-implements an upload, no caller guesses whether object storage
//! exists, and a provider that can only fetch a public URL says so instead of
//! receiving pixels it cannot read.

use base64::{engine::general_purpose::STANDARD, Engine};
use tokio_util::sync::CancellationToken;

use crate::ai::contracts::{ImageReference, MediaForm, MediaReference, VideoTaskInput};
use crate::foundation::app_error::{AppError, AppResult};

/// Inline pixels inflate a request body by about a third, so the total is
/// capped well below the providers' own request limits.
const MAX_INLINE_TOTAL_BYTES: usize = 64 * 1024 * 1024;

/// Deliver every frame a video task carries, keeping which frame is which.
pub(crate) async fn deliver_task(
    task: VideoTaskInput<ImageReference>,
    forms: &[MediaForm],
    cancellation: &CancellationToken,
) -> AppResult<VideoTaskInput<MediaReference>> {
    Ok(match task {
        VideoTaskInput::TextToVideo => VideoTaskInput::TextToVideo,
        VideoTaskInput::ImageToVideo { first_frame } => {
            let [first_frame] = deliver_frames([first_frame], forms, cancellation).await?;
            VideoTaskInput::ImageToVideo { first_frame }
        }
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            let [first_frame, last_frame] =
                deliver_frames([first_frame, last_frame], forms, cancellation).await?;
            VideoTaskInput::FirstLastFrame {
                first_frame,
                last_frame,
            }
        }
        VideoTaskInput::ReferenceImages { images } => VideoTaskInput::ReferenceImages {
            images: deliver(images, forms, cancellation).await?,
        },
    })
}

async fn deliver_frames<const FRAMES: usize>(
    frames: [ImageReference; FRAMES],
    forms: &[MediaForm],
    cancellation: &CancellationToken,
) -> AppResult<[MediaReference; FRAMES]> {
    deliver(frames.to_vec(), forms, cancellation)
        .await?
        .try_into()
        .map_err(|_| AppError::internal("Reference delivery lost a frame"))
}

/// Deliver rendered references in the first form the adapter can consume.
pub(crate) async fn deliver(
    references: Vec<ImageReference>,
    forms: &[MediaForm],
    cancellation: &CancellationToken,
) -> AppResult<Vec<MediaReference>> {
    if references.is_empty() {
        return Ok(Vec::new());
    }
    match resolve(forms).await? {
        MediaForm::PublicUrl => publish(references, cancellation).await,
        MediaForm::InlineBase64 => inline(references),
    }
}

/// A public URL only exists once the user has configured object storage; the
/// next declared form is then the one to use.
async fn resolve(forms: &[MediaForm]) -> AppResult<MediaForm> {
    for form in forms {
        match form {
            MediaForm::PublicUrl if crate::object_storage::available().await => {
                return Ok(MediaForm::PublicUrl)
            }
            MediaForm::InlineBase64 => return Ok(MediaForm::InlineBase64),
            MediaForm::PublicUrl => continue,
        }
    }
    if forms.is_empty() {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::CapabilityNotSupported,
            "This provider's API takes no reference media",
        ));
    }
    Err(AppError::not_configured(
        "This model reads reference media from a public URL only. Configure object storage to use it.",
    ))
}

async fn publish(
    references: Vec<ImageReference>,
    cancellation: &CancellationToken,
) -> AppResult<Vec<MediaReference>> {
    let mut published = Vec::with_capacity(references.len());
    for reference in references {
        let upload = crate::object_storage::upload_media(reference.png, "image/png");
        let url = tokio::select! {
            biased;
            _ = cancellation.cancelled() => {
                return Err(AppError::cancelled("Generation was cancelled"))
            }
            url = upload => url?,
        };
        published.push(MediaReference::PublicUrl { url });
    }
    Ok(published)
}

fn inline(references: Vec<ImageReference>) -> AppResult<Vec<MediaReference>> {
    let mut encoded_references = Vec::with_capacity(references.len());
    let mut total_bytes = 0;
    for reference in references {
        let uri = format!("data:image/png;base64,{}", STANDARD.encode(&reference.png));
        total_bytes += uri.len();
        if total_bytes > MAX_INLINE_TOTAL_BYTES {
            return Err(AppError::invalid(format!(
                "Reference media exceeds the {} MiB inline budget; attach fewer or smaller images",
                MAX_INLINE_TOTAL_BYTES / (1024 * 1024)
            )));
        }
        encoded_references.push(MediaReference::DataUri { uri });
    }
    Ok(encoded_references)
}
