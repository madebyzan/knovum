//! SiliconFlow image and video models. Facts are read from `docs.siliconflow.cn`
//! and `docs.siliconflow.com` - the image and video API references, the per-model
//! request schemas and the release notes - as of 2026-11-29.
//!
//! The two doc sites are two products: China (`api.siliconflow.cn`, the default
//! endpoint here) and International (`api.siliconflow.com`), and an entry says
//! which site publishes it. Left out: the `Wan-AI/Wan2.2-*-A14B` video models,
//! retired on 2026-11-10 and publishing no duration; `FLUX.1-schnell` and
//! `FLUX.1-dev`, retired on the China site in 2025; the `FLUX.1-Kontext-*`
//! family, which requires a picture and publishes no size control; and
//! `OpenMOSS-Team/MOSS-Image`, whose sizes are not documented either.

use super::{
    all_image_ratios, mib, video_spec, video_spec_from_frame, CatalogCell, CataloguedModel,
    VendorCatalog, IMAGE, IMAGE_TO_VIDEO, KEYFRAMED_VIDEO, TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::contracts::ImageAspectRatio;
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

/// The `image_size` enum these models publish holds a square, a 16:9 and a 9:16;
/// its portrait frames are 3:4 and 1:2, which the product does not offer.
fn three_way_ratios() -> Vec<ImageAspectRatio> {
    vec![
        ImageAspectRatio::Square,
        ImageAspectRatio::Widescreen,
        ImageAspectRatio::Vertical,
    ]
}

/// Kolors publishes 1:1 and 9:16 of the frames on offer; its other two sizes are
/// 3:4 and 1:2.
fn portrait_square_ratios() -> Vec<ImageAspectRatio> {
    vec![ImageAspectRatio::Square, ImageAspectRatio::Vertical]
}

fn image_model(
    pattern: &'static str,
    max_reference_images: u8,
    aspect_ratios: Vec<ImageAspectRatio>,
) -> CataloguedModel {
    let bytes = mib(8) * u32::from(max_reference_images.min(1));
    let image = ImageModelSpec::with_references(max_reference_images, bytes, aspect_ratios);
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(IMAGE, Some(image), None),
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
        // `/v1/images/generations`, whose `image` field takes a picture beside
        // the prompt, and `/v1/video/submit`, where the adapter sends one first
        // frame and neither a duration nor a ratio. 5-15 s is the only video span
        // either site documents.
        protocol: ModelSpec::protocol(
            TEXT_VISION_MEDIA,
            Some(ImageModelSpec::with_references(
                1,
                mib(8),
                all_image_ratios(),
            )),
            Some(video_spec_from_frame(
                IMAGE_TO_VIDEO,
                VideoDuration::span(5, 15),
                1,
                mib(8),
            )),
        ),
        models: vec![
            // ---- image ----
            // Both sites. `image_size` covers 1:1, 16:9, 9:16, 3:2 and 2:3, and
            // the schema's `image` field takes one picture.
            image_model("Qwen/Qwen-Image", 1, all_image_ratios()),
            // Both sites. The China reference states that `image_size` does not
            // apply to the Edit models while the international one recommends
            // the same seven sizes, so the frames stay as published there.
            image_model("Qwen/Qwen-Image-Edit", 1, all_image_ratios()),
            // China only, where `image2` and `image3` carry two pictures more.
            image_model("Qwen/Qwen-Image-Edit-2509", 3, all_image_ratios()),
            // China only, and its `image` field makes it image-to-image as well.
            image_model("Kwai-Kolors/Kolors", 1, portrait_square_ratios()),
            // International only, and no picture: these schemas document no
            // image input field at all.
            image_model("black-forest-labs/FLUX.2", 0, three_way_ratios()),
            image_model("Tongyi-MAI/Z-Image", 0, three_way_ratios()),
            // International only. `image_prompt` would take a picture, but it is
            // not the `image` field the reference shape sends, so the entry
            // promises none. Covers `FLUX-1.1-pro-Ultra` too.
            image_model("black-forest-labs/FLUX-1.1-pro", 0, all_image_ratios()),
            // ---- video ----
            // China only, and the one video model its guide lists since
            // 2026-11-10: `images[]` carries a `first_frame` role, a `last_frame`
            // role or both, at 480p or 768p, for 5 to 15 whole seconds.
            video_model(
                "MiniMaxAI/MiniMax-H3",
                video_spec(KEYFRAMED_VIDEO, VideoDuration::span(5, 15), 2, mib(8)),
            ),
        ],
    });
    &CATALOG
}
