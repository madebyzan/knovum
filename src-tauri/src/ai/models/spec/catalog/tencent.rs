//! Tencent TokenHub Hunyuan: `hy-video-v1.5` and `hy-image-v3.5-preview`.
//! Facts are read from `cloud.tencent.com/document/product/1823` - the TokenHub
//! vision-generation guides and model list - and its `tencentcloud.com` mirror.
//! The model list marks `hy-image-v3`, `hy-image-v3.0` and `hy-image-lite`
//! offline (2026-11-12 and 2026-09-15), so none of them is catalogued even
//! though the image guide still documents the `v3-generation` endpoint; the
//! native Tencent Cloud actions (`SubmitHunyuanToVideoJob` and friends) carry no
//! model id at all and are a different API than the one Knovum speaks.

use super::{
    all_image_ratios, mib, video_spec_from_frame, CatalogCell, CataloguedModel, VendorCatalog,
    IMAGE_TO_VIDEO, TEXT_VISION_IMAGE, TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::contracts::ImageAspectRatio;
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration};

/// What the image adapter actually sends: `size` is a pixel string, and it maps
/// `16:9` and `9:16` and squares every other ratio, so only these three frames
/// survive the trip.
fn mapped_ratios() -> Vec<ImageAspectRatio> {
    vec![
        ImageAspectRatio::Square,
        ImageAspectRatio::Widescreen,
        ImageAspectRatio::Vertical,
    ]
}

/// The TokenHub model list writes `hy-video-1.5` and the invocation guide writes
/// `hy-video-v1.5`. Both spellings are official, so both resolve to one spec.
fn hy_video(pattern: &'static str) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(
            VIDEO,
            None,
            // `aspect_ratio` (16:9, 9:16, 1:1, 4:3, 3:4) is text-to-video only:
            // once `image` or `image_url` is present the clip takes the
            // picture's frame, and the version is fixed at 5 s and 720p.
            Some(video_spec_from_frame(
                IMAGE_TO_VIDEO,
                VideoDuration::fixed(5),
                1,
                mib(10),
            )),
        ),
    }
}

pub(super) fn catalog() -> &'static VendorCatalog {
    static CATALOG: CatalogCell = CatalogCell::new(|| VendorCatalog {
        // An identifier the catalog does not list still reaches
        // `/wand/hunyuan-image/v3-generation` and `/wand/hunyuan-video/
        // generation`: up to three pictures in `images` at 10 MB each, and one
        // first frame that decides the clip's own frame.
        protocol: ModelSpec::protocol(
            TEXT_VISION_MEDIA,
            Some(ImageModelSpec::with_references(3, mib(10), mapped_ratios())),
            Some(video_spec_from_frame(
                IMAGE_TO_VIDEO,
                VideoDuration::fixed(5),
                1,
                mib(10),
            )),
        ),
        models: vec![
            // ---- video ----
            hy_video("hy-video-v1.5"),
            hy_video("hy-video-1.5"),
            // ---- image ----
            // A chat-shaped request: up to 20 pictures at 20 MB each travel in
            // `messages[].content[].image_url.url` on the `v35-generation`
            // endpoint, not in the `images` array the adapter sends today, and
            // `size` is free-form within a 4K-pixel area.
            CataloguedModel {
                pattern: "hy-image-v3.5-preview",
                spec: ModelSpec::catalog(
                    TEXT_VISION_IMAGE,
                    Some(ImageModelSpec::with_references(
                        20,
                        mib(20),
                        all_image_ratios(),
                    )),
                    None,
                ),
            },
        ],
    });
    &CATALOG
}
