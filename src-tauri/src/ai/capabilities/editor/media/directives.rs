use percent_encoding::percent_decode_str;

use crate::ai::contracts::{ImageAspectRatio, VideoAspectRatio};
use crate::spaces::assets::markdown_media;

const MEDIA_DIRECTIVE_SCHEME: &str = "knovum-gen://";
pub(super) const MAX_GENERATED_MEDIA_PER_TURN: usize = 16;
const MAX_PROMPT_CHARS: usize = 1_500;
/// The clip lengths an article may ask for. Which lengths one model generates
/// is that model's spec, checked when the clip is generated.
const DEFAULT_VIDEO_DURATION_SECONDS: u16 = 5;
const MIN_VIDEO_DURATION_SECONDS: u16 = 4;
const MAX_VIDEO_DURATION_SECONDS: u16 = 10;
/// The frame a directive keeps when it asks for one the product does not offer.
const DEFAULT_IMAGE_ASPECT_RATIO: ImageAspectRatio = ImageAspectRatio::Widescreen;
const DEFAULT_VIDEO_ASPECT_RATIO: VideoAspectRatio = VideoAspectRatio::Widescreen;

/// Modalities supported by Knovum's inline Markdown generation directive protocol
/// (`knovum-gen://<kind>?prompt=...`). Extending Knovum with future modalities (e.g. audio)
/// requires adding a variant here and a matching generation handler in `media::mod`.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum EditorMediaKind {
    Image,
    Video,
}

impl EditorMediaKind {
    pub(crate) const fn progress_label(self) -> &'static str {
        match self {
            Self::Image => "illustration",
            Self::Video => "video",
        }
    }

    fn from_host(host: &str) -> Option<Self> {
        match host {
            "image" => Some(Self::Image),
            "video" => Some(Self::Video),
            _ => None,
        }
    }
}

/// One directive a writing model emitted, with the frame it asked for already
/// typed: `aspect` and `duration` are untrusted URL query values, so what
/// survives parsing is a frame and a length the product offers, and nothing else.
#[derive(Clone, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum MediaGenerationDirective {
    Image {
        prompt: String,
        aspect_ratio: ImageAspectRatio,
    },
    Video {
        prompt: String,
        aspect_ratio: VideoAspectRatio,
        duration_seconds: u16,
    },
}

impl MediaGenerationDirective {
    pub(crate) fn kind(&self) -> EditorMediaKind {
        match self {
            Self::Image { .. } => EditorMediaKind::Image,
            Self::Video { .. } => EditorMediaKind::Video,
        }
    }
}

pub(crate) fn collect_directives(markdown: &str) -> Vec<MediaGenerationDirective> {
    let mut directives = Vec::new();
    let _ = markdown_media::rewrite_markdown_media(markdown, |dest_url| {
        if directives.len() < MAX_GENERATED_MEDIA_PER_TURN {
            if let Some(directive) = parse_directive(dest_url) {
                if !directives.contains(&directive) {
                    directives.push(directive);
                }
            }
        }
        Ok(None)
    });
    directives
}

pub(crate) fn parse_directive(dest_url: &str) -> Option<MediaGenerationDirective> {
    let rest = dest_url.trim().strip_prefix(MEDIA_DIRECTIVE_SCHEME)?;
    let (host, query) = rest.split_once('?')?;
    let kind = EditorMediaKind::from_host(host)?;

    let mut prompt = None;
    let mut aspect = None;
    let mut duration_seconds = DEFAULT_VIDEO_DURATION_SECONDS;

    for pair in query.split('&') {
        let Some((key, value)) = pair.split_once('=') else {
            continue;
        };
        let normalized = value.replace('+', " ");
        let decoded = percent_decode_str(&normalized).decode_utf8().ok()?;
        let trimmed = decoded.trim();
        match key {
            "prompt" if !trimmed.is_empty() => {
                prompt = Some(trimmed.chars().take(MAX_PROMPT_CHARS).collect::<String>());
            }
            "aspect" => aspect = Some(trimmed.to_owned()),
            "duration" => {
                if let Ok(parsed) = trimmed.parse::<u16>() {
                    duration_seconds =
                        parsed.clamp(MIN_VIDEO_DURATION_SECONDS, MAX_VIDEO_DURATION_SECONDS);
                }
            }
            _ => {}
        }
    }

    let prompt = prompt?;
    Some(match kind {
        EditorMediaKind::Image => MediaGenerationDirective::Image {
            prompt,
            aspect_ratio: image_aspect_ratio(aspect.as_deref()),
        },
        EditorMediaKind::Video => MediaGenerationDirective::Video {
            prompt,
            aspect_ratio: video_aspect_ratio(aspect.as_deref()),
            duration_seconds,
        },
    })
}

/// The frame an image directive asked for. The value is an untrusted query
/// string, so one the vocabulary does not have keeps the frame an article is
/// written in: the picture is still generated, in a frame Knovum offers.
fn image_aspect_ratio(requested: Option<&str>) -> ImageAspectRatio {
    requested
        .and_then(|value| {
            ImageAspectRatio::ALL
                .into_iter()
                .find(|ratio| ratio.as_str() == value)
        })
        .unwrap_or(DEFAULT_IMAGE_ASPECT_RATIO)
}

/// The same for a clip, whose vocabulary is narrower: a video is played, so the
/// frames a player fills are the only ones on offer.
fn video_aspect_ratio(requested: Option<&str>) -> VideoAspectRatio {
    requested
        .and_then(|value| {
            VideoAspectRatio::ALL
                .into_iter()
                .find(|ratio| ratio.as_str() == value)
        })
        .unwrap_or(DEFAULT_VIDEO_ASPECT_RATIO)
}
