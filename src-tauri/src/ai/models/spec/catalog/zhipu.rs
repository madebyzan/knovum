//! Zhipu AI (BigModel): CogVideoX video, GLM-Image and CogView image models.
//! Facts are read from `docs.bigmodel.cn` - the async video API reference, the
//! image API reference and the per-model guide pages. `cogvideox` (v1) and
//! `cogview-3` are absent from every current model enum, so neither is listed.

use super::{
    all_image_ratios, mib, video_spec, video_spec_from_frame, CatalogCell, CataloguedModel,
    VendorCatalog, IMAGE, IMAGE_TO_VIDEO, KEYFRAMED_VIDEO, TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

/// The image endpoints carry no picture at all - `image_url` belongs to the
/// video request only - so every Zhipu image model is prompt-only, and `size` is
/// a pixel string rather than a ratio.
fn image_model(pattern: &'static str) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(
            IMAGE,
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
        // `/videos/generations` and `/images/generations`. The video adapter
        // sends a single `image_url` and neither `size` nor `duration`, so the
        // frame follows the picture and the model's own 5 s default applies;
        // the image adapter sends a `size` and no picture.
        protocol: ModelSpec::protocol(
            TEXT_VISION_MEDIA,
            Some(ImageModelSpec::prompt_only(all_image_ratios())),
            Some(video_spec_from_frame(
                IMAGE_TO_VIDEO,
                VideoDuration::fixed(5),
                1,
                mib(5),
            )),
        ),
        models: vec![
            // ---- video ----
            // First and last frame travel as one `image_url` array of exactly
            // two strings, which only CogVideoX-3's request schema defines.
            video_model(
                "cogvideox-3",
                video_spec(KEYFRAMED_VIDEO, VideoDuration::choices([5, 10]), 2, mib(5)),
            ),
            // `duration` is absent from the shared CogVideoX schema, so a request
            // cannot ask for a length; 5 s is the documented default.
            video_model(
                "cogvideox-2",
                video_spec(IMAGE_TO_VIDEO, VideoDuration::fixed(5), 1, mib(5)),
            ),
            video_model(
                "cogvideox-flash",
                video_spec(IMAGE_TO_VIDEO, VideoDuration::fixed(5), 1, mib(5)),
            ),
            // ---- image ----
            image_model("glm-image"),
            // Covers the `cogview-4-250304` snapshot; `cogview-4-flash` does not
            // exist in the API enum.
            image_model("cogview-4"),
        ],
    });
    &CATALOG
}
