//! OpenRouter image and video models, read from `openrouter.ai/docs` and from the
//! live catalogs `GET /api/v1/images/models` and `GET /api/v1/videos/models` of
//! 2026-11-29. Kling, LTXV, PixVerse and `openai/sora-2` survive in the prose but
//! not in either catalog, so none is listed. Also absent: the avatar, edit and
//! upscale video rows that publish no duration, the image rows that require a
//! reference, and rows the protocol below already states as well.

use super::{
    all_image_ratios, mib, video_spec, CatalogCell, CataloguedModel, VendorCatalog, IMAGE,
    IMAGE_TO_VIDEO, KEYFRAMED_VIDEO, REFERENCED_VIDEO, TEXT_VISION_IMAGE, TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::contracts::{ImageAspectRatio, VideoAspectRatio, VideoInputMode};
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

/// The frames the product offers, as slices so that an entry fits on one line.
const FRAMES: &[ImageAspectRatio] = &ImageAspectRatio::ALL;
const RATIOS: &[VideoAspectRatio] = &VideoAspectRatio::ALL;
/// `gpt-image-1-mini` and `gpt-5-image` publish `1:1`, `3:2`, `2:3` and `auto`.
const UPRIGHT: &[ImageAspectRatio] = &[
    ImageAspectRatio::Square,
    ImageAspectRatio::Landscape,
    ImageAspectRatio::Portrait,
];
/// Veo, Omni and Gen-4.5 publish 16:9 and 9:16; Mischief and Hailuo 2.3, 16:9.
const NO_SQUARE: &[VideoAspectRatio] = &[VideoAspectRatio::Widescreen, VideoAspectRatio::Vertical];
const WIDE_ONLY: &[VideoAspectRatio] = &[VideoAspectRatio::Widescreen];
/// Reference images but a first frame only: no keyframed mode between them.
const FRAMED_AND_REFERENCED: &[VideoInputMode] = &[
    VideoInputMode::TextToVideo,
    VideoInputMode::ImageToVideo,
    VideoInputMode::ReferenceImages,
];

/// The builders bake what a family shares - capabilities, modes, frames and the
/// count a frame mode carries - into a name; zero references is prompt-only.
fn image(pattern: &'static str, refs: u8, frames: &[ImageAspectRatio]) -> CataloguedModel {
    let bytes = mib(8) * u32::from(refs.min(1));
    let image = ImageModelSpec::with_references(refs, bytes, frames.to_vec());
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(IMAGE, Some(image), None),
    }
}
/// A chat model that also answers with a picture, so it reads text and images.
fn vision_image(pattern: &'static str, refs: u8, frames: &[ImageAspectRatio]) -> CataloguedModel {
    let bytes = mib(8) * u32::from(refs.min(1));
    let image = ImageModelSpec::with_references(refs, bytes, frames.to_vec());
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(TEXT_VISION_IMAGE, Some(image), None),
    }
}

/// `refs` is what the reference mode carries; a frame mode takes the frames it
/// names whatever `refs` says.
fn video_entry(
    pattern: &'static str,
    input_modes: &[VideoInputMode],
    duration: VideoDuration,
    aspect_ratios: &[VideoAspectRatio],
    refs: u8,
) -> CataloguedModel {
    let video = VideoModelSpec {
        aspect_ratios: aspect_ratios.to_vec(),
        ..video_spec(input_modes, duration, refs, mib(8))
    };
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(VIDEO, None, Some(video)),
    }
}

/// Both ends of the clip can be pinned, and every frame is offered.
fn keyframed(pattern: &'static str, duration: VideoDuration) -> CataloguedModel {
    video_entry(pattern, KEYFRAMED_VIDEO, duration, RATIOS, 2)
}
fn keyframed_wide(pattern: &'static str, duration: VideoDuration) -> CataloguedModel {
    video_entry(pattern, KEYFRAMED_VIDEO, duration, NO_SQUARE, 2)
}
/// One starting picture decides the clip.
fn from_frame(pattern: &'static str, duration: VideoDuration) -> CataloguedModel {
    video_entry(pattern, IMAGE_TO_VIDEO, duration, RATIOS, 1)
}
fn from_frame_wide(pattern: &'static str, duration: VideoDuration) -> CataloguedModel {
    video_entry(pattern, IMAGE_TO_VIDEO, duration, NO_SQUARE, 1)
}
fn from_frame_16_9(pattern: &'static str, duration: VideoDuration) -> CataloguedModel {
    video_entry(pattern, IMAGE_TO_VIDEO, duration, WIDE_ONLY, 1)
}
/// Sixteen is the global `input_references` ceiling OpenRouter states.
fn referenced(pattern: &'static str, duration: VideoDuration, refs: u8) -> CataloguedModel {
    video_entry(pattern, REFERENCED_VIDEO, duration, RATIOS, refs)
}
fn framed_referenced(pattern: &'static str, duration: VideoDuration, refs: u8) -> CataloguedModel {
    video_entry(pattern, FRAMED_AND_REFERENCED, duration, RATIOS, refs)
}

/// Every Grok Imagine video model runs one to fifteen seconds.
fn grok_span() -> VideoDuration {
    VideoDuration::span(1, 15)
}

pub(super) fn catalog() -> &'static VendorCatalog {
    static CATALOG: CatalogCell = CatalogCell::new(|| {
        // An identifier neither live catalog lists still reaches `POST /images`
        // and `POST /videos`: a prompt, a frame, a duration and one picture, in
        // `input_references` or as a `frame_images` first frame, which is what the
        // adapters send. The span is the envelope of the published durations.
        let shape_image = ImageModelSpec::with_references(1, mib(8), all_image_ratios());
        let shape_video = video_spec(IMAGE_TO_VIDEO, VideoDuration::span(1, 30), 1, mib(8));
        VendorCatalog {
            protocol: ModelSpec::protocol(TEXT_VISION_MEDIA, Some(shape_image), Some(shape_video)),
            models: vec![
                // ---- image ----
                // Deprecated upstream, still routed: `gpt-image-2` shuts down
                // 2027-02-10, `gpt-image-1-mini` on 2026-12-01.
                image("openai/gpt-image-2.6", 16, FRAMES),
                image("openai/gpt-image-2.5", 16, FRAMES),
                image("openai/gpt-image-2", 16, FRAMES),
                image("openai/gpt-image-1-mini", 16, UPRIGHT),
                vision_image("openai/gpt-5.4-image-2", 16, FRAMES),
                vision_image("openai/gpt-5-image", 16, UPRIGHT),
                vision_image("google/gemini-3.1-flash-image", 14, FRAMES),
                vision_image("google/gemini-3.1-flash-lite-image", 14, FRAMES),
                vision_image("google/gemini-3-pro-image", 14, FRAMES),
                vision_image("google/gemini-2.5-flash-image", 3, FRAMES),
                vision_image("google/gemini-nano-banana-2.1", 14, FRAMES),
                vision_image("tencent/hy-image-v3.5-preview", 20, FRAMES),
                // Seedream 5 splits: `5-0` takes fourteen references, `5-5` ten;
                // FLUX.2 too, `-klein-4b` four and the rest eight.
                image("bytedance-seed/seedream-5-0", 14, FRAMES),
                image("bytedance-seed/seedream-5-5", 10, FRAMES),
                image("bytedance-seed/seedream-4.5", 14, FRAMES),
                image("black-forest-labs/flux.2-pro", 8, FRAMES),
                image("black-forest-labs/flux.2-max", 8, FRAMES),
                image("black-forest-labs/flux.2-flex", 8, FRAMES),
                image("black-forest-labs/flux.2-klein-4b", 4, FRAMES),
                image("black-forest-labs/flux-3-image", 10, FRAMES),
                image("x-ai/grok-imagine-image-2.0", 5, FRAMES),
                // ---- video ----
                // `supported_frame_images` decides the modes: both frames make a
                // model keyframed, reference images make it referenced.
                keyframed_wide("google/veo-3.1", VideoDuration::choices([4, 6, 8])),
                keyframed_wide("google/gemini-omni-1.2-flash", VideoDuration::span(3, 15)),
                keyframed_wide("google/gemini-omni-1.1-flash", VideoDuration::span(3, 8)),
                from_frame_wide("runway/gen-4.5", VideoDuration::span(2, 10)),
                from_frame_16_9("tbc/mischief-1", VideoDuration::choices([3, 5])),
                from_frame_16_9("minimax/hailuo-2.3", VideoDuration::choices([6, 10])),
                keyframed("minimax/hailuo-3", VideoDuration::span(5, 15)),
                from_frame("heygen/heygen-video-1", VideoDuration::span(5, 30)),
                keyframed("black-forest-labs/flux-3-video", VideoDuration::span(5, 20)),
                keyframed("alibaba/wan-3.0-prime", VideoDuration::span(2, 30)),
                referenced("alibaba/wan-3.0", VideoDuration::span(2, 30), 16),
                // Both HappyHorse versions publish the same limits.
                framed_referenced("alibaba/happyhorse-1", VideoDuration::span(3, 15), 16),
                from_frame("x-ai/grok-imagine-video-1.5-lite", grok_span()),
                referenced("x-ai/grok-imagine-video-1.5", grok_span(), 14),
                framed_referenced("x-ai/grok-imagine-video", grok_span(), 7),
                // Seedance lists `-1` beside its span: the provider picks, which
                // no request can ask for. One prefix covers each tier's variants.
                referenced("bytedance/seedance-2.5", VideoDuration::span(4, 30), 16),
                referenced("bytedance/seedance-2.0", VideoDuration::span(4, 15), 16),
            ],
        }
    });
    &CATALOG
}
