//! Together AI image and video models. Facts are read from `docs.together.ai` -
//! the image and video API references, the serverless model catalog and the Wan
//! 2.7 and Seedance 2.5 quickstarts - as of 2026-11-29.
//!
//! Together documents no per-picture byte cap and no reference ceiling for most
//! models, and the catalog rows it leaves as "not documented" stay out of here:
//! an entry needs a duration and a frame it can name. `FLUX.1-kontext-*` needs an
//! `image_url` the adapter cannot deliver, so it is not listed either.

use super::{
    all_image_ratios, mib, video_spec, video_spec_from_frame, CatalogCell, CataloguedModel,
    VendorCatalog, IMAGE, IMAGE_TO_VIDEO, KEYFRAMED_VIDEO, REFERENCED_VIDEO, TEXT_TO_VIDEO,
    TEXT_VISION_IMAGE, TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::contracts::ExecutionCapability as Capability;
use crate::ai::contracts::VideoInputMode;
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

/// `wan2.7-r2v` rejects `frame_images` outright, so the reference mode is the
/// only one it answers.
const REFERENCED_ONLY: &[VideoInputMode] = &[VideoInputMode::ReferenceImages];

/// Every image entry is prompt-only: `reference_images` and `image_url` exist in
/// the request schema, but `image_references::ReferenceApi::for_provider` names
/// no shape for Together, so the adapter has no field to put a picture in.
fn image_model(pattern: &'static str, capabilities: &'static [Capability]) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(
            capabilities,
            Some(ImageModelSpec::prompt_only(all_image_ratios())),
            None,
        ),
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
        // `/v1/images/generations`, where the adapter sends `width` and `height`
        // as multiples of eight, and `/v2/videos`, where it sends a prompt, the
        // same two numbers and one first frame inside `media.frame_images`. The
        // span is the envelope of the per-model spans Together documents.
        protocol: ModelSpec::protocol(
            TEXT_VISION_MEDIA,
            Some(ImageModelSpec::prompt_only(all_image_ratios())),
            Some(video_spec(
                IMAGE_TO_VIDEO,
                VideoDuration::span(2, 30),
                1,
                mib(8),
            )),
        ),
        models: vec![
            // ---- image ----
            // `width` and `height` are multiples of eight - 256 to 1920 on the
            // FLUX.2 line - so every frame the product offers is expressible.
            image_model("black-forest-labs/FLUX.2", IMAGE),
            image_model("black-forest-labs/FLUX.1.1-pro", IMAGE),
            // Covers `FLUX.1-schnell-Free` as well.
            image_model("black-forest-labs/FLUX.1-schnell", IMAGE),
            image_model("ByteDance-Seed/Seedream", IMAGE),
            image_model("Qwen/Qwen-Image", IMAGE),
            // The Nano Banana line reads pictures as well as prompts, and
            // `reference_images` is its documented input - which the adapter
            // cannot send, so the entries stay prompt-only.
            image_model("google/flash-image", TEXT_VISION_IMAGE),
            image_model("google/gemini-3-pro-image", TEXT_VISION_IMAGE),
            // ---- video ----
            // Wan 2.7 takes `resolution` and `ratio` rather than the `width` and
            // `height` the adapter sends; the ratio enum covers all three frames.
            video_model(
                "Wan-AI/wan2.7-t2v",
                video_spec(TEXT_TO_VIDEO, VideoDuration::span(2, 15), 0, 0),
            ),
            // `frame_images` carries a first frame, a last one, or both.
            video_model(
                "Wan-AI/wan2.7-i2v",
                video_spec(KEYFRAMED_VIDEO, VideoDuration::span(2, 15), 2, mib(8)),
            ),
            // "Multiple" reference images is all Together publishes; five is the
            // largest count its examples show.
            video_model(
                "Wan-AI/wan2.7-r2v",
                video_spec(REFERENCED_ONLY, VideoDuration::span(2, 10), 5, mib(8)),
            ),
            // Seedance 2.5 documents its ceilings numerically: two frames and
            // thirty reference images. It publishes no `ratio`, `width` or
            // `height` at all, so no frame is offered alongside it.
            video_model(
                "ByteDance/Seedance-2.5",
                video_spec_from_frame(REFERENCED_VIDEO, VideoDuration::span(4, 30), 30, mib(8)),
            ),
        ],
    });
    &CATALOG
}
