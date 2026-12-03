//! Google Gemini: the Gemini API and Vertex AI (now the Gemini Enterprise Agent
//! Platform) media models. Facts are read from `ai.google.dev/gemini-api/docs`
//! and `docs.cloud.google.com`; the Imagen and Veo 3.0 lines those pages mark
//! shut down are absent here, as are the `*-generate-preview` ids retired on
//! 2026-10-22.
//!
//! No `veo-3.1-*-generate-001` id is listed either, although those three are
//! live: they are Vertex / Gemini Enterprise Agent Platform models, reached at
//! `{region}-aiplatform.googleapis.com` with OAuth, polled with
//! `:fetchPredictOperation` rather than an operation read, and answered with
//! `response.videos[].gcsUri` rather than a generated sample (google.md §1).
//! This connection is a Gemini API key against `generativelanguage.googleapis.com`,
//! and the Gemini API retired every Veo id on it — `veo-3.0-generate-001` and
//! `veo-3.0-fast-generate-001` on 2026-06-30, and the
//! `veo-3.1-generate-preview` / `-fast-` / `-lite-` family on 2026-10-22, per
//! `ai.google.dev/gemini-api/docs/deprecations` and
//! `ai.google.dev/gemini-api/docs/veo` ("The Veo 3.1 Preview in the Gemini API
//! has been shut down"). An entry for a model this adapter can never reach would
//! promise a request that always fails. What answers the Gemini API today is the
//! Gemini Omni line, through the Interactions API the video adapter speaks (§6).

use super::{
    all_image_ratios, mib, video_spec, CatalogCell, CataloguedModel, VendorCatalog, IMAGE_TO_VIDEO,
    REFERENCED_VIDEO, TEXT_VISION_IMAGE, TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::contracts::{VideoAspectRatio, VideoInputMode};
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

/// The bytes one picture of an Omni video request may carry.
///
/// Google publishes no per-image cap for this model (§6.8), so the budget comes
/// from the figures it does publish: the Gemini API takes at most 100 MB of
/// inline media in a request, and `reference_to_video` takes up to 6 pictures
/// (§6.8). Those pictures travel base64-encoded, a third larger than the pixels,
/// and this repository's own inline delivery refuses an encoded body over 64 MiB
/// (`providers::reference_delivery::MAX_INLINE_TOTAL_BYTES`). 6 MiB is the
/// largest whole number of megabytes that keeps six pictures inside all three at
/// once: 36 MiB of pixels, 48 MiB encoded.
const OMNI_PICTURE_BYTES: u32 = mib(6);

/// Omni publishes `16:9` and `9:16` for a clip (§6.6): no square, and the frame
/// is a request field in every input mode, including the ones with a picture.
fn clip(
    input_modes: &[VideoInputMode],
    duration: VideoDuration,
    max_reference_images: u8,
    max_bytes_per_image: u32,
) -> VideoModelSpec {
    VideoModelSpec {
        aspect_ratios: vec![VideoAspectRatio::Widescreen, VideoAspectRatio::Vertical],
        ..video_spec(
            input_modes,
            duration,
            max_reference_images,
            max_bytes_per_image,
        )
    }
}

fn video_model(pattern: &'static str, spec: VideoModelSpec) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(VIDEO, None, Some(spec)),
    }
}

/// Every Nano Banana model reads text and pictures and answers with both, so
/// the references travel as `contents[].parts[]` - `inlineData` or a
/// `fileData.fileUri` - rather than in a field of their own.
fn image_model(pattern: &'static str, max_reference_images: u8) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(
            TEXT_VISION_IMAGE,
            Some(ImageModelSpec::with_references(
                max_reference_images,
                mib(7),
                all_image_ratios(),
            )),
            None,
        ),
    }
}

pub(super) fn catalog() -> &'static VendorCatalog {
    static CATALOG: CatalogCell = CatalogCell::new(|| VendorCatalog {
        // An identifier the catalog does not list still reaches
        // `:generateContent` for an image and `POST /interactions` for a clip.
        // The image adapter reads references on any `gemini-*-image` id and
        // budgets three of them, and the video adapter names a task for a prompt
        // or one picture within the frame and length window the Interactions API
        // publishes for it (§6.6, §6.7).
        protocol: ModelSpec::protocol(
            TEXT_VISION_MEDIA,
            Some(ImageModelSpec::with_references(
                3,
                mib(7),
                all_image_ratios(),
            )),
            Some(clip(
                IMAGE_TO_VIDEO,
                VideoDuration::span(3, 15),
                1,
                OMNI_PICTURE_BYTES,
            )),
        ),
        models: vec![
            // ---- video ----
            // Four modes, each named in `generation_config.video_config.task`:
            // a prompt, a first frame, both ends of an interpolated clip, and a
            // reference set of up to 6 pictures (§6.3, §6.7, §6.8).
            video_model(
                "gemini-omni-1.2-flash",
                clip(
                    REFERENCED_VIDEO,
                    VideoDuration::span(3, 15),
                    6,
                    OMNI_PICTURE_BYTES,
                ),
            ),
            // Live, and routes to 1.2 on 2026-12-03 (§6.1), so the same facts.
            video_model(
                "gemini-omni-1.1-flash",
                clip(
                    REFERENCED_VIDEO,
                    VideoDuration::span(3, 15),
                    6,
                    OMNI_PICTURE_BYTES,
                ),
            ),
            // ---- image ----
            image_model("gemini-3-pro-image", 14),
            // 10 object pictures plus 4 character pictures; more than the
            // adapter's `gemini-3` prefix rule grants it today.
            image_model("gemini-nano-banana-2.1", 14),
            image_model("gemini-3.1-flash-image", 14),
            image_model("gemini-3.1-flash-lite-image", 14),
            image_model("gemini-2.5-flash-image", 3),
        ],
    });
    &CATALOG
}
