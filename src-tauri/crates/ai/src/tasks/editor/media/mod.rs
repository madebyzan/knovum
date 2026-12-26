mod directives;
mod generation;

use std::collections::BTreeMap;

use crate::{channel::EventSink, AiRuntime};
use futures::stream::{self, StreamExt, TryStreamExt};
use tokio_util::sync::CancellationToken;

use self::directives::{
    collect_directives, parse_directive, EditorMediaKind, MediaGenerationDirective,
};
use self::generation::{generate_media_asset, resolve_targets};
use crate::{
    channel::send_channel_event,
    contracts::{ExecutionCapability, RoutingPurpose},
    settings,
    tasks::stream::TaskStreamEvent,
};
use knovum_documents::markdown_media;
use knovum_foundation::app_error::{AppError, AppResult};

const MAX_CONCURRENT_MEDIA_JOBS: usize = 3;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct EditorMediaCapabilities {
    pub image: bool,
    pub video: bool,
}

impl EditorMediaCapabilities {
    pub fn detect(app: &AiRuntime) -> Self {
        Self {
            image: routing_available(
                app,
                RoutingPurpose::ImageGeneration,
                ExecutionCapability::ImageGeneration,
            ),
            video: routing_available(
                app,
                RoutingPurpose::VideoGeneration,
                ExecutionCapability::VideoGeneration,
            ),
        }
    }

    pub const fn any(self) -> bool {
        self.image || self.video
    }

    pub const fn supports(self, kind: EditorMediaKind) -> bool {
        match kind {
            EditorMediaKind::Image => self.image,
            EditorMediaKind::Video => self.video,
        }
    }

    pub fn prompt_guidance(self) -> String {
        if !self.any() {
            return "\nNever invent fake local file paths or broken placeholder media URLs."
                .to_owned();
        }
        let mut lines = vec![
            "\nYou can author complete multimodal Markdown articles by embedding generated visual media wherever it enriches the article (cover, chapter illustrations, visual examples, or motion clips):".to_owned(),
        ];
        if self.image {
            lines.push(
                "- Images: `![descriptive caption](knovum-gen://image?prompt=<URL-encoded detailed visual prompt>&aspect=16:9)` (supported aspect ratios: `1:1`, `3:2`, `2:3`, `4:3`, `3:4`, `16:9`, `9:16`, `21:9`).".to_owned(),
            );
        }
        if self.video {
            lines.push(
                "- Videos: `![descriptive caption](knovum-gen://video?prompt=<URL-encoded detailed motion prompt>&aspect=16:9&duration=5)` (supported aspect ratios: `1:1`, `16:9`, `9:16`, `4:3`, `3:4`; duration: `4`–`10` seconds).".to_owned(),
            );
        }
        lines.push(
            "Knovum generates and embeds each directive automatically in parallel. Use rich, coherent visual prompts when media fits the request, and never invent fake local file paths or broken URLs.".to_owned(),
        );
        lines.join("\n")
    }
}

fn routing_available(
    app: &AiRuntime,
    purpose: RoutingPurpose,
    capability: ExecutionCapability,
) -> bool {
    let Ok(selection) = settings::default_selection(app, purpose) else {
        return false;
    };
    settings::resolve_task(app, selection, capability).is_ok()
}

/// Materializes every `knovum-gen://<kind>?...` directive emitted by a built-in writing model
/// into real persisted Space assets (`asset://localhost/...`) using bounded parallel execution.
pub async fn materialize_generated_media(
    app: &AiRuntime,
    markdown: &str,
    capabilities: EditorMediaCapabilities,
    events: &EventSink<TaskStreamEvent>,
    cancellation: &CancellationToken,
) -> AppResult<String> {
    let directives: Vec<MediaGenerationDirective> = collect_directives(markdown)
        .into_iter()
        .filter(|directive| capabilities.supports(directive.kind()))
        .collect();
    if directives.is_empty() {
        return Ok(markdown.to_owned());
    }

    let targets = resolve_targets(app, &directives)?;
    let total = directives.len();
    let jobs = directives
        .into_iter()
        .enumerate()
        .map(|(index, directive)| {
            let target = targets.target_for(directive.kind())?.clone();
            Ok((index, directive, target))
        })
        .collect::<AppResult<Vec<_>>>()?;

    let urls_by_directive: BTreeMap<MediaGenerationDirective, String> = stream::iter(jobs)
        .map(|(index, directive, target)| async move {
            if cancellation.is_cancelled() {
                return Err(AppError::cancelled("AI task was cancelled"));
            }
            let _ = send_channel_event(
                events,
                TaskStreamEvent::ThinkingDelta {
                    text: format!(
                        "\nGenerating {} ({}/{total})...",
                        directive.kind().progress_label(),
                        index + 1
                    ),
                },
            );
            let url = generate_media_asset(app, &target, &directive, events, cancellation).await?;
            Ok::<_, AppError>((directive, url))
        })
        .buffer_unordered(MAX_CONCURRENT_MEDIA_JOBS)
        .try_collect()
        .await?;

    markdown_media::rewrite_markdown_media(markdown, |dest_url| {
        Ok(parse_directive(dest_url)
            .and_then(|directive| urls_by_directive.get(&directive).cloned()))
    })
    .map_err(AppError::internal)
}

#[cfg(test)]
mod tests;
