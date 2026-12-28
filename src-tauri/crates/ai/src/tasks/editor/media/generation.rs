use std::{path::Path, sync::Arc};

use crate::{channel::EventSink, AiRuntime};
use tokio_util::sync::CancellationToken;

use super::directives::{EditorMediaKind, MediaGenerationDirective};
use crate::{
    capabilities::{
        image::{self, ImageGenerationRequest},
        video::{self, VideoGenerationRequest},
    },
    channel::send_channel_event,
    contracts::{
        ExecutionCapability, ImageAspectRatio, RoutingPurpose, TaskExecutionTarget,
        VideoAspectRatio, VideoTaskInput,
    },
    settings,
    tasks::stream::TaskStreamEvent,
};
use knovum_documents::markdown_media::{
    persist_detected_image_bytes as persist_detected_bytes, persist_detected_video_bytes,
    to_webview_url,
};
use knovum_foundation::app_error::{AppError, AppResult};

pub(super) struct ResolvedMediaTargets {
    image: Option<TaskExecutionTarget>,
    video: Option<TaskExecutionTarget>,
}

impl ResolvedMediaTargets {
    pub(super) fn target_for(&self, kind: EditorMediaKind) -> AppResult<&TaskExecutionTarget> {
        let target = match kind {
            EditorMediaKind::Image => self.image.as_ref(),
            EditorMediaKind::Video => self.video.as_ref(),
        };
        target.ok_or_else(|| AppError::invalid("Media generation target is not configured"))
    }
}

pub(super) fn resolve_targets(
    app: &AiRuntime,
    directives: &[MediaGenerationDirective],
) -> AppResult<ResolvedMediaTargets> {
    let needs_image = directives
        .iter()
        .any(|directive| directive.kind() == EditorMediaKind::Image);
    let needs_video = directives
        .iter()
        .any(|directive| directive.kind() == EditorMediaKind::Video);
    let image = if needs_image {
        let selection = settings::default_selection(app, RoutingPurpose::ImageGeneration)?;
        Some(settings::resolve_task(
            app,
            selection,
            ExecutionCapability::ImageGeneration,
        )?)
    } else {
        None
    };
    let video = if needs_video {
        let selection = settings::default_selection(app, RoutingPurpose::VideoGeneration)?;
        Some(settings::resolve_task(
            app,
            selection,
            ExecutionCapability::VideoGeneration,
        )?)
    } else {
        None
    };
    Ok(ResolvedMediaTargets { image, video })
}

pub(super) async fn generate_media_asset(
    app: &AiRuntime,
    target: &TaskExecutionTarget,
    directive: &MediaGenerationDirective,
    events: &EventSink<TaskStreamEvent>,
    cancellation: &CancellationToken,
) -> AppResult<String> {
    let kind = directive.kind();
    let bytes = match directive {
        MediaGenerationDirective::Image {
            prompt,
            aspect_ratio,
        } => generate_image_bytes(app, target, prompt, *aspect_ratio, events, cancellation).await?,
        MediaGenerationDirective::Video {
            prompt,
            aspect_ratio,
            duration_seconds,
        } => {
            generate_video_bytes(
                app,
                target,
                prompt,
                *aspect_ratio,
                *duration_seconds,
                events,
                cancellation,
            )
            .await?
        }
    };
    let paths = app.shared_paths();
    let managed = knovum_foundation::blocking::run(move || match kind {
        EditorMediaKind::Image => persist_detected_bytes(paths.as_ref(), bytes),
        EditorMediaKind::Video => persist_detected_video_bytes(paths.as_ref(), bytes),
    })
    .await
    .map_err(AppError::internal)?;
    to_webview_url(Path::new(&managed)).map_err(AppError::internal)
}

fn stream_progress(
    events: &EventSink<TaskStreamEvent>,
) -> knovum_external_agents::task::ProgressCallback {
    let channel = events.clone();
    Arc::new(move |message: String| {
        let _ = send_channel_event(
            &channel,
            TaskStreamEvent::ThinkingDelta {
                text: format!("\n{message}"),
            },
        );
    })
}

async fn generate_image_bytes(
    app: &AiRuntime,
    target: &TaskExecutionTarget,
    prompt: &str,
    aspect_ratio: ImageAspectRatio,
    events: &EventSink<TaskStreamEvent>,
    cancellation: &CancellationToken,
) -> AppResult<Vec<u8>> {
    match target {
        TaskExecutionTarget::Model(model_target) => {
            let generated = image::generate(
                ImageGenerationRequest {
                    target: model_target.clone(),
                    prompt: prompt.to_owned(),
                    aspect_ratio: Some(aspect_ratio),
                    resolution: None,
                    quality: None,
                    references: Vec::new(),
                },
                cancellation,
            )
            .await?;
            Ok(generated.bytes)
        }
        TaskExecutionTarget::Agent { runtime_kind } => {
            app.external_agent_ready().await?;
            let policy = crate::settings::external_agent_policy(app, runtime_kind)?;
            knovum_external_agents::task::artifact(
                app.paths(),
                knovum_external_agents::task::ArtifactTaskRequest {
                    kind: runtime_kind.clone(),
                    policy,
                    instruction: format!(
                        "Create the requested illustration as PNG with aspect ratio {}.\n{prompt}",
                        aspect_ratio.as_str()
                    ),
                    sources: Vec::new(),
                    format: knovum_external_agents::task::ArtifactFormat::Png,
                },
                cancellation.clone(),
                Some(stream_progress(events)),
            )
            .await
        }
    }
}

/// A directive in an article describes a clip; it attaches no frames, so the
/// model path always asks for a video generated from a prompt.
async fn generate_video_bytes(
    app: &AiRuntime,
    target: &TaskExecutionTarget,
    prompt: &str,
    aspect_ratio: VideoAspectRatio,
    duration_seconds: u16,
    events: &EventSink<TaskStreamEvent>,
    cancellation: &CancellationToken,
) -> AppResult<Vec<u8>> {
    match target {
        TaskExecutionTarget::Model(model_target) => {
            let generated = video::generate(
                VideoGenerationRequest {
                    target: model_target.clone(),
                    prompt: prompt.to_owned(),
                    aspect_ratio,
                    duration_seconds,
                    resolution: None,
                    audio: None,
                    task: VideoTaskInput::TextToVideo,
                },
                cancellation,
                |_| Ok(()),
            )
            .await?;
            Ok(generated.bytes)
        }
        TaskExecutionTarget::Agent { runtime_kind } => {
            app.external_agent_ready().await?;
            let policy = crate::settings::external_agent_policy(app, runtime_kind)?;
            knovum_external_agents::task::artifact(
                app.paths(),
                knovum_external_agents::task::ArtifactTaskRequest {
                    kind: runtime_kind.clone(),
                    policy,
                    instruction: format!(
                        "Create a {duration_seconds} second MP4 video with aspect ratio {}.\n{prompt}",
                        aspect_ratio.as_str()
                    ),
                    sources: Vec::new(),
                    format: knovum_external_agents::task::ArtifactFormat::Mp4,
                },
                cancellation.clone(),
                Some(stream_progress(events)),
            )
            .await
        }
    }
}
