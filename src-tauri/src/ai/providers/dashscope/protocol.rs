//! The Alibaba Model Studio video protocols, and the one place a model
//! identifier picks one.
//!
//! Two generations of the same API coexist and post to almost the same paths,
//! so the generation a model speaks decides which fields carry its frames and
//! whether its size is a tier or literal pixels. That decision is made here,
//! from the identifier alone; an adapter reads a finished request and never
//! inspects a name of its own.
//!
//! QianwenAI mirrors these native paths and bodies verbatim behind a single
//! global root, so its video adapter reads this same table instead of keeping a
//! second copy that could drift.

use serde::Deserialize;

use super::video_request::{self, CreateWanRequest, VideoSubmission, WanParameters};
use crate::ai::contracts::{VideoAspectRatio, VideoGenerationInput};
use crate::foundation::app_error::AppResult;

/// The path every video model posts to, except the keyframe ones.
const VIDEO_SYNTHESIS_PATH: &str = "services/aigc/video-generation/video-synthesis";
/// The endpoint the first-and-last-frame models post to instead.
const KEYFRAME_SYNTHESIS_PATH: &str = "services/aigc/image2video/video-synthesis";

/// The video protocol one identifier speaks.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum VideoProtocol {
    /// wan2.7 / wan3.0: every picture is a typed `input.media[]` entry, sized by
    /// `parameters.resolution` and, where the model documents one,
    /// `parameters.ratio`.
    Unified { ratio: bool, last_frame: bool },
    /// wan2.6 / 2.5 / 2.2 / wanx2.1 image-to-video: `input.img_url` carries the
    /// only frame, and that frame decides the aspect.
    LegacyFirstFrame { tier: PixelTier },
    /// The same generations from a prompt alone: no picture field exists, so the
    /// caller's frame becomes a literal `parameters.size`.
    LegacyTextToVideo { tier: PixelTier },
    /// wan2.6-r2v: `input.reference_urls[]`.
    LegacyReferences,
    /// wanx2.1-vace-plus: `input.function` beside `input.ref_images_url[]`.
    LegacyVace,
    /// wan2.2-kf2v-flash / wanx2.1-kf2v-plus, on an endpoint of their own.
    LegacyKeyframes,
}

/// The pixel tier a request asks for. Each model publishes its own list of
/// tiers and of literal sizes; these are the two every arm below may send.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum PixelTier {
    Pixels720,
    Pixels1080,
}

impl VideoProtocol {
    /// The protocol one identifier speaks. This match is the only place a model
    /// name decides a request shape.
    pub(super) fn of(model: &str) -> Self {
        match model {
            // wan3.0 is the all-in-one model: both ends of the clip and references.
            name if name.starts_with("wan3.0") => Self::Unified {
                ratio: true,
                last_frame: true,
            },
            // wan2.7-i2v documents no ratio: its first frame decides the aspect.
            name if name.starts_with("wan2.7-i2v") => Self::Unified {
                ratio: false,
                last_frame: true,
            },
            // wan2.7-t2v and -r2v take a frame, but r2v has no last_frame type.
            name if name.starts_with("wan2.7") => Self::Unified {
                ratio: true,
                last_frame: false,
            },
            name if name.starts_with("wan2.6-r2v") => Self::LegacyReferences,
            name if name.starts_with("wanx2.1-vace") => Self::LegacyVace,
            name if name.contains("-kf2v") => Self::LegacyKeyframes,
            // The wan2.2 `-plus` models publish 480P and 1080P only, so their
            // literals are not the 720P ones every other model shares.
            name if name.starts_with("wan2.2-t2v-plus") => Self::LegacyTextToVideo {
                tier: PixelTier::Pixels1080,
            },
            name if name.starts_with("wan2.2-i2v-plus") => Self::LegacyFirstFrame {
                tier: PixelTier::Pixels1080,
            },
            name if name.contains("-i2v") => Self::LegacyFirstFrame {
                tier: PixelTier::Pixels720,
            },
            name if name.starts_with("wan") => Self::LegacyTextToVideo {
                tier: PixelTier::Pixels720,
            },
            // An identifier no arm names is served by the catalog's protocol
            // spec, which claims one frame taken from the picture itself and no
            // last frame, so the newest protocol answers it without a ratio.
            _ => Self::Unified {
                ratio: false,
                last_frame: false,
            },
        }
    }

    /// The AIGC path this protocol posts to, under the provider's `/api/v1` root.
    pub(super) fn path(self) -> &'static str {
        match self {
            Self::LegacyKeyframes => KEYFRAME_SYNTHESIS_PATH,
            _ => VIDEO_SYNTHESIS_PATH,
        }
    }

    /// The size and length parameters this protocol documents. A literal
    /// `parameters.size` is the only way the prompt and reference models hear a
    /// frame; the others take a `parameters.resolution` tier.
    pub(super) fn parameters(
        self,
        aspect_ratio: VideoAspectRatio,
        duration_seconds: u16,
    ) -> WanParameters<'static> {
        let tier = self.tier();
        let (resolution, requested_ratio, size) = match self {
            Self::LegacyTextToVideo { .. } | Self::LegacyReferences | Self::LegacyVace => {
                (None, None, Some(tier.size(aspect_ratio)))
            }
            Self::Unified { ratio: true, .. } => {
                (Some(tier.resolution()), Some(aspect_ratio.as_str()), None)
            }
            _ => (Some(tier.resolution()), None, None),
        };
        WanParameters {
            resolution,
            ratio: requested_ratio,
            size,
            duration: duration_seconds,
            prompt_extend: true,
        }
    }

    fn tier(self) -> PixelTier {
        match self {
            Self::LegacyFirstFrame { tier } | Self::LegacyTextToVideo { tier } => tier,
            _ => PixelTier::Pixels720,
        }
    }
}

impl PixelTier {
    /// The value for `parameters.resolution`.
    const fn resolution(self) -> &'static str {
        match self {
            Self::Pixels720 => "720P",
            Self::Pixels1080 => "1080P",
        }
    }

    /// The value for `parameters.size`, which the legacy models take as literal
    /// `宽*高` pixels rather than as a tier plus a frame.
    const fn size(self, ratio: VideoAspectRatio) -> &'static str {
        match (self, ratio) {
            (Self::Pixels720, VideoAspectRatio::Widescreen) => "1280*720",
            (Self::Pixels720, VideoAspectRatio::Vertical) => "720*1280",
            (Self::Pixels720, VideoAspectRatio::Square) => "960*960",
            (Self::Pixels1080, VideoAspectRatio::Widescreen) => "1920*1080",
            (Self::Pixels1080, VideoAspectRatio::Vertical) => "1080*1920",
            (Self::Pixels1080, VideoAspectRatio::Square) => "1440*1440",
        }
    }
}

/// The submission for one request: where it posts and what it posts.
pub(crate) fn create_wan_request<'a>(
    model: &'a str,
    req: &'a VideoGenerationInput,
) -> AppResult<VideoSubmission<'a>> {
    let protocol = VideoProtocol::of(model);
    Ok(VideoSubmission {
        path: protocol.path(),
        request: CreateWanRequest {
            model,
            input: video_request::wan_input(protocol, model, req)?,
            parameters: protocol.parameters(req.aspect_ratio, req.duration_seconds),
        },
    })
}

#[derive(Deserialize)]
pub(crate) struct WanResponse {
    pub output: Option<WanOutput>,
    pub code: Option<String>,
    pub message: Option<String>,
}

#[derive(Deserialize)]
pub(crate) struct WanOutput {
    pub task_id: String,
    pub task_status: String,
    pub video_url: Option<String>,
    pub code: Option<String>,
    pub message: Option<String>,
}
