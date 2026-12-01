//! OpenAI image models, and the generic OpenAI-compatible endpoints that share
//! the same adapter. Facts are read from `developers.openai.com` - the Images
//! API reference, the per-model pages and the deprecations page - as of
//! 2026-11-29.
//!
//! OpenAI has no video generation API: the Sora 2 models and the whole Videos
//! API were shut down on 2026-09-24 with no one-to-one replacement, so neither
//! an entry nor the protocol below claims video.

use super::{
    all_image_ratios, CatalogCell, CataloguedModel, VendorCatalog, IMAGE, TEXT_VISION_IMAGE,
};
use crate::ai::contracts::ImageAspectRatio;
use crate::ai::models::spec::{ImageModelSpec, ModelSpec};

/// The three frames the `gpt-image-1.5` and `gpt-image-1-mini` size menus
/// publish (`1024x1024`, `1536x1024`, `1024x1536`); from `gpt-image-2` on a
/// request may ask for any ratio inside 1:3-3:1, so the widescreen frames join
/// them.
fn three_sizes() -> Vec<ImageAspectRatio> {
    vec![
        ImageAspectRatio::Square,
        ImageAspectRatio::Landscape,
        ImageAspectRatio::Portrait,
    ]
}

/// Every OpenAI image entry is prompt-only. `/v1/images/edits` does take up to
/// 16 pictures, but `image_references::ReferenceApi::for_provider` names no shape
/// for OpenAI or for a generic OpenAI-compatible endpoint, so the adapter has no
/// field to put a picture in and the catalog promises none.
fn image(pattern: &'static str, aspect_ratios: Vec<ImageAspectRatio>) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(
            IMAGE,
            Some(ImageModelSpec::prompt_only(aspect_ratios)),
            None,
        ),
    }
}

pub(super) fn catalog() -> &'static VendorCatalog {
    static CATALOG: CatalogCell = CatalogCell::new(|| VendorCatalog {
        // An identifier the catalog does not list still reaches
        // `/v1/images/generations`, which takes a prompt and a `size` the adapter
        // derives from the frame asked for.
        protocol: ModelSpec::protocol(
            TEXT_VISION_IMAGE,
            Some(ImageModelSpec::prompt_only(all_image_ratios())),
            None,
        ),
        models: vec![
            // One spec serves both variants of a version, so the version prefix
            // covers `-sunburst`, `-flare` and their dated snapshots together.
            image("gpt-image-2.6", all_image_ratios()),
            image("gpt-image-2.5", all_image_ratios()),
            // Deprecated but still serving: `gpt-image-2` shuts down 2027-02-10,
            // `gpt-image-1.5` and `gpt-image-1-mini` on 2026-12-01.
            image("gpt-image-2", all_image_ratios()),
            image("gpt-image-1.5", three_sizes()),
            image("gpt-image-1-mini", three_sizes()),
            // Absent on purpose: `gpt-image-1` (shut down 2026-10-23),
            // `chatgpt-image-latest` (a ChatGPT alias, gone 2026-12-01),
            // `dall-e-2` and `dall-e-3` (retired 2026-05-12), and every `sora-2`
            // id (shut down 2026-09-24).
        ],
    });
    &CATALOG
}
