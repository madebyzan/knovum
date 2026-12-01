//! MiniMax (Hailuo) image and video models.
//!
//! Facts are read from the MiniMax platform documentation: the V1
//! `video_generation` reference behind the Hailuo and 01 families, and the
//! `image_generation` reference behind `image-01`. Only models that reference
//! documents are listed, because an entry is a promise that the request
//! `ai::providers::minimax` builds will be accepted; the H3 family publishes a
//! different multimodal `content[]` protocol on a V2 route this adapter does not
//! post, so it is left to the protocol spec rather than promised.

use super::{
    all_image_ratios, mib, video_spec_from_frame, CatalogCell, CataloguedModel, VendorCatalog,
    IMAGE, KEYFRAMED_VIDEO, TEXT_TO_VIDEO, TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::contracts::VideoInputMode;
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

/// `first_frame_image` and `last_frame_image` take JPG, JPEG, PNG or WebP under
/// 20 MB, with a short side above 300 px.
const FRAME_BYTES: u32 = mib(20);

/// `/v1/image_generation` reads one character subject from
/// `subject_reference.image_file`, under 10 MB, and takes the frame as a ratio
/// from a menu that covers every frame the product offers.
fn subject_image() -> ImageModelSpec {
    ImageModelSpec::with_references(1, mib(10), all_image_ratios())
}

/// `/v1/video_generation` publishes no ratio field at all: the frame comes from
/// the picture, or from the model when there is none.
fn video(modes: &[VideoInputMode], seconds: u16, frames: u8) -> VideoModelSpec {
    video_spec_from_frame(modes, VideoDuration::fixed(seconds), frames, FRAME_BYTES)
}

fn video_model(pattern: &'static str, video: VideoModelSpec) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(VIDEO, None, Some(video)),
    }
}

fn image_model(pattern: &'static str, image: ImageModelSpec) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(IMAGE, Some(image), None),
    }
}

pub(super) fn catalog() -> &'static VendorCatalog {
    static CATALOG: CatalogCell = CatalogCell::new(|| VendorCatalog {
        // What the adapter does for an identifier no entry covers: one route, a
        // first frame beside the prompt, and the two documented lengths.
        protocol: ModelSpec::protocol(
            TEXT_VISION_MEDIA,
            Some(ImageModelSpec::prompt_only(all_image_ratios())),
            Some(video(
                &[VideoInputMode::TextToVideo, VideoInputMode::ImageToVideo],
                6,
                1,
            )),
        ),
        models: vec![
            // ---- video ----
            // `last_frame_image` appears only in this model's request schema.
            video_model("MiniMax-Hailuo-02", video(KEYFRAMED_VIDEO, 6, 2)),
            video_model("T2V-01", video(TEXT_TO_VIDEO, 6, 0)),
            // `first_frame_image` is required, so a prompt alone is not a task
            // these models can be asked for. The pattern also covers
            // `-Director` and `-live`, which publish the same limits.
            video_model("I2V-01", video(&[VideoInputMode::ImageToVideo], 6, 1)),
            // One subject holding one picture; the endpoint has no text-only path.
            video_model("S2V-01", video(&[VideoInputMode::ReferenceImages], 6, 1)),
            // ---- image ----
            image_model("image-01", subject_image()),
        ],
    });
    &CATALOG
}
