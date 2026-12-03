//! Kling AI image and video models, read from the API documentation at
//! <https://kling.ai/document-api>.
//!
//! Every entry is an identifier the legacy `/v1` paths accept, because that is the
//! request shape `ai::providers::kling` speaks. Kling 4.0, 4.0 Flash and 3.0 Turbo
//! are published only on the vendor's newer per-model paths (`/text-to-video/kling-4.0`
//! and its siblings), so they are left out rather than promised: an entry for a model
//! the adapter cannot reach would offer modes that always fail. The vendor's update of
//! 07/15/2026 keeps the legacy paths available with "no current plans for deprecation".

use super::{
    all_image_ratios, mib, video_spec, CatalogCell, CataloguedModel, VendorCatalog, IMAGE,
    KEYFRAMED_VIDEO, MEDIA, REFERENCED_VIDEO, VIDEO,
};
use crate::ai::contracts::VideoInputMode;
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

/// Every picture field on Kling's `/v1` media endpoints carries the same budget:
/// JPG, JPEG or PNG, at least 300 px on the short side, no more than 10 MB.
const PICTURE_BYTES: u32 = mib(10);

fn image(max_reference_images: u8) -> ImageModelSpec {
    ImageModelSpec::with_references(max_reference_images, PICTURE_BYTES, all_image_ratios())
}

fn video(
    modes: &[VideoInputMode],
    duration: VideoDuration,
    max_reference_images: u8,
) -> VideoModelSpec {
    video_spec(modes, duration, max_reference_images, PICTURE_BYTES)
}

fn image_model(pattern: &'static str, max_reference_images: u8) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(IMAGE, Some(image(max_reference_images)), None),
    }
}

fn video_model(
    pattern: &'static str,
    modes: &[VideoInputMode],
    duration: VideoDuration,
    max_reference_images: u8,
) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(
            VIDEO,
            None,
            Some(video(modes, duration, max_reference_images)),
        ),
    }
}

pub(super) fn catalog() -> &'static VendorCatalog {
    static CATALOG: CatalogCell = CatalogCell::new(|| VendorCatalog {
        // What `ai::providers::kling` does for an identifier no entry covers: the
        // classic paths, where `text2video` takes the ratio, `image2video` takes the
        // frames it names and neither reads a list of pictures.
        protocol: ModelSpec::protocol(
            MEDIA,
            Some(image(1)),
            Some(video(KEYFRAMED_VIDEO, VideoDuration::span(3, 15), 0)),
        ),
        models: vec![
            // ---- video ----
            // 2.5 Turbo and 2.6 publish two lengths; `duration` is a string there.
            video_model(
                "kling-v2-5-turbo",
                KEYFRAMED_VIDEO,
                VideoDuration::choices([5, 10]),
                0,
            ),
            video_model(
                "kling-v2-6",
                KEYFRAMED_VIDEO,
                VideoDuration::choices([5, 10]),
                0,
            ),
            // Kling 3.0 is one identifier for the video model and the Image 3.0 model,
            // and both are live: text2video/image2video for clips, generations for stills.
            CataloguedModel {
                pattern: "kling-v3",
                spec: ModelSpec::catalog(
                    MEDIA,
                    Some(image(1)),
                    Some(video(KEYFRAMED_VIDEO, VideoDuration::span(3, 15), 0)),
                ),
            },
            // The omni generation reads one `image_list` whose entries name a frame's
            // role, so it covers every mode: a prompt, a first frame, both frames, and
            // up to seven pictures (the vendor's own sum with reference elements).
            CataloguedModel {
                pattern: "kling-v3-omni",
                spec: ModelSpec::catalog(
                    MEDIA,
                    Some(image(10)),
                    Some(video(REFERENCED_VIDEO, VideoDuration::span(3, 15), 7)),
                ),
            },
            video_model(
                "kling-video-o1",
                REFERENCED_VIDEO,
                VideoDuration::span(3, 10),
                7,
            ),
            // ---- image ----
            // `generations` publishes a single `image` field; `omni-image` publishes an
            // `image_list` capped at ten pictures and elements together.
            image_model("kling-v2-1", 1),
            image_model("kling-image-o1", 10),
        ],
    });
    &CATALOG
}
