mod directives;
mod generation;

use std::{collections::BTreeMap, sync::Arc};

use tauri::{ipc::Channel, AppHandle};
use tokio::{sync::Semaphore, task::JoinSet};
use tokio_util::sync::CancellationToken;

use self::directives::{
    collect_directives, parse_directive, EditorMediaKind, MediaGenerationDirective,
};
use self::generation::{generate_and_persist, resolve_targets};
use crate::{
    ai::{
        channel::send_channel_event,
        contracts::{ExecutionCapability, RoutingPurpose},
        settings,
        tasks::stream::TaskStreamEvent,
    },
    documents::markdown_media,
    foundation::app_error::{AppError, AppResult},
};

const MAX_CONCURRENT_MEDIA_JOBS: usize = 3;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct EditorMediaCapabilities {
    pub(crate) image: bool,
    pub(crate) video: bool,
}

impl EditorMediaCapabilities {
    pub(crate) fn detect(app: &AppHandle) -> Self {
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

    pub(crate) const fn any(self) -> bool {
        self.image || self.video
    }

    pub(crate) const fn supports(self, kind: EditorMediaKind) -> bool {
        match kind {
            EditorMediaKind::Image => self.image,
            EditorMediaKind::Video => self.video,
        }
    }

    pub(crate) fn prompt_guidance(self) -> String {
        if !self.any() {
            return "\nNever invent fake local file paths or broken placeholder media URLs."
                .to_owned();
        }
        let mut lines = vec![
            "\nYou can author complete multimodal Markdown articles by embedding generated visual media wherever it enriches the article (cover, chapter illustrations, visual examples, or motion clips):".to_owned(),
        ];
        if self.image {
            lines.push(
                "- Images: `![descriptive caption](knovum-gen://image?prompt=<URL-encoded detailed visual prompt>&aspect=16:9)` (supported aspect ratios: `1:1`, `3:2`, `2:3`, `16:9`, `9:16`).".to_owned(),
            );
        }
        if self.video {
            lines.push(
                "- Videos: `![descriptive caption](knovum-gen://video?prompt=<URL-encoded detailed motion prompt>&aspect=16:9&duration=5)` (supported aspect ratios: `1:1`, `16:9`, `9:16`; duration: `4`–`10` seconds).".to_owned(),
            );
        }
        lines.push(
            "Knovum generates and embeds each directive automatically in parallel. Use rich, coherent visual prompts when media fits the request, and never invent fake local file paths or broken URLs.".to_owned(),
        );
        lines.join("\n")
    }
}

fn routing_available(
    app: &AppHandle,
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
pub(crate) async fn materialize_generated_media(
    app: &AppHandle,
    markdown: &str,
    capabilities: EditorMediaCapabilities,
    events: &Channel<TaskStreamEvent>,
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
    let semaphore = Arc::new(Semaphore::new(MAX_CONCURRENT_MEDIA_JOBS));
    let mut tasks: JoinSet<AppResult<(MediaGenerationDirective, String)>> = JoinSet::new();

    for (index, directive) in directives.into_iter().enumerate() {
        let app_handle = app.clone();
        let target = targets.target_for(directive.kind())?.clone();
        let events_channel = events.clone();
        let token = cancellation.clone();
        let permits = Arc::clone(&semaphore);
        tasks.spawn(async move {
            let _permit = permits
                .acquire_owned()
                .await
                .map_err(|_| AppError::internal("Media generation semaphore closed"))?;
            if token.is_cancelled() {
                return Err(AppError::cancelled("AI task was cancelled"));
            }
            let _ = send_channel_event(
                &events_channel,
                TaskStreamEvent::ThinkingDelta {
                    text: format!(
                        "\nGenerating {} ({}/{total})...",
                        directive.kind().progress_label(),
                        index + 1
                    ),
                },
            );
            let url =
                generate_and_persist(&app_handle, &target, &directive, &events_channel, &token)
                    .await?;
            Ok((directive, url))
        });
    }

    let mut urls_by_directive: BTreeMap<MediaGenerationDirective, String> = BTreeMap::new();
    while let Some(joined) = tasks.join_next().await {
        match joined {
            Ok(Ok((directive, url))) => {
                urls_by_directive.insert(directive, url);
            }
            Ok(Err(error)) => {
                tasks.abort_all();
                return Err(error);
            }
            Err(join_error) => {
                tasks.abort_all();
                return Err(AppError::internal(format!(
                    "Media generation task failed: {join_error}"
                )));
            }
        }
    }

    markdown_media::rewrite_markdown_media(markdown, |dest_url| {
        Ok(parse_directive(dest_url)
            .and_then(|directive| urls_by_directive.get(&directive).cloned()))
    })
    .map_err(AppError::internal)
}

#[cfg(test)]
mod tests;
