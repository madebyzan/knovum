//! xAI Grok Imagine image and video models. Facts are read from `docs.x.ai` -
//! the image and video generation guides, the Imagine capability page and the
//! per-model pages - as of 2026-11-29.
//!
//! The 2025 stack is gone from those pages: `grok-2-image`, `grok-image`,
//! `grok-video` and the `/v1/image` and `/v1/video` routes have no model page
//! left, so none of them is catalogued.

use super::{
    all_image_ratios, mib, video_spec, CatalogCell, CataloguedModel, VendorCatalog, IMAGE,
    IMAGE_TO_VIDEO, REFERENCED_VIDEO, TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::contracts::VideoInputMode;
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

/// `grok-imagine-video` rejects `last_frame`, so its reference mode sits beside
/// image-to-video with no keyframed mode between them.
const FRAMED_AND_REFERENCED: &[VideoInputMode] = &[
    VideoInputMode::TextToVideo,
    VideoInputMode::ImageToVideo,
    VideoInputMode::ReferenceImages,
];

/// Every Imagine image model reads at least one picture beside the prompt, and
/// every one publishes the five frames the product offers.
fn image(max_reference_images: u8) -> ImageModelSpec {
    ImageModelSpec::with_references(max_reference_images, mib(8), all_image_ratios())
}

fn image_model(pattern: &'static str, max_reference_images: u8) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(IMAGE, Some(image(max_reference_images)), None),
    }
}

fn video_model(pattern: &'static str, spec: VideoModelSpec) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(VIDEO, None, Some(spec)),
    }
}

pub(super) fn catalog() -> &'static VendorCatalog {
    static CATALOG: CatalogCell = CatalogCell::new(|| VendorCatalog {
        // An identifier the catalog does not list still reaches
        // `/v1/images/generations`, `/v1/images/edits` and
        // `/v1/videos/generations`: a prompt with one picture beside it, and for
        // video a duration with either a frame or a reference set. Seven
        // references is the smallest count the Imagine video models publish.
        protocol: ModelSpec::protocol(
            TEXT_VISION_MEDIA,
            Some(image(1)),
            Some(video_spec(
                FRAMED_AND_REFERENCED,
                VideoDuration::span(1, 15),
                7,
                mib(8),
            )),
        ),
        models: vec![
            // ---- image ----
            // Multi-image editing reads up to five sources through `images[]`.
            image_model("grok-imagine-image-2.0", 5),
            // The 1.0 model documents a single source through `image` and leaves
            // its `images[]` count unpublished; its dated alias
            // `grok-imagine-image-2026-03-02` resolves here too.
            image_model("grok-imagine-image", 1),
            // ---- video ----
            // Seven references and no last frame, which this model rejects.
            video_model(
                "grok-imagine-video",
                video_spec(FRAMED_AND_REFERENCED, VideoDuration::span(1, 15), 7, mib(8)),
            ),
            // Fourteen references, a last frame, and the mid-clip keyframes the
            // guide adds on top of them.
            video_model(
                "grok-imagine-video-1.5",
                video_spec(REFERENCED_VIDEO, VideoDuration::span(1, 15), 14, mib(8)),
            ),
            // Distilled: a prompt and one starting picture, no anchors, no set.
            // Listed apart from `-1.5`, whose longer pattern would otherwise
            // claim the reference modes this model does not have.
            video_model(
                "grok-imagine-video-1.5-lite",
                video_spec(IMAGE_TO_VIDEO, VideoDuration::span(1, 15), 1, mib(8)),
            ),
        ],
    });
    &CATALOG
}
