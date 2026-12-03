//! Alibaba Cloud Model Studio (DashScope) and the QianwenAI mirror of the same
//! models. Image and video facts are read from the Model Studio API references;
//! the mirror publishes the same identifiers and the same limits.

use super::{
    all_image_ratios, mib, video_spec, video_spec_from_frame, CatalogCell, CataloguedModel,
    VendorCatalog, IMAGE, IMAGE_TO_VIDEO, KEYFRAMED_VIDEO, REFERENCED_VIDEO, TEXT_TO_VIDEO,
    TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

fn image(max_reference_images: u8, max_bytes_per_image: u32) -> ImageModelSpec {
    if max_reference_images == 0 {
        ImageModelSpec::prompt_only(all_image_ratios())
    } else {
        ImageModelSpec::with_references(
            max_reference_images,
            max_bytes_per_image,
            all_image_ratios(),
        )
    }
}

fn image_model(pattern: &'static str, max_reference_images: u8, max_bytes: u32) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(IMAGE, Some(image(max_reference_images, max_bytes)), None),
    }
}

fn reference_only_image_model(
    pattern: &'static str,
    max_reference_images: u8,
    max_bytes: u32,
) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(
            IMAGE,
            Some(ImageModelSpec::reference_required(
                max_reference_images,
                max_bytes,
                all_image_ratios(),
            )),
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
        // An identifier the catalog does not list still reaches the DashScope
        // multimodal and video-synthesis endpoints, which take one reference
        // image and no last frame.
        protocol: ModelSpec::protocol(
            TEXT_VISION_MEDIA,
            Some(image(1, mib(10))),
            Some(video_spec_from_frame(
                IMAGE_TO_VIDEO,
                VideoDuration::fixed(5),
                1,
                mib(10),
            )),
        ),
        models: vec![
            // ---- image ----
            image_model("qwen-image-3.0", 3, mib(10)),
            image_model("qwen-image-2.1", 10, mib(10)),
            image_model("qwen-image-2.0", 3, mib(10)),
            image_model("wan2.7-image", 9, mib(20)),
            image_model("wan2.6-image", 4, mib(10)),
            image_model("wan2.6-t2i", 0, 0),
            // The two editors below wan2.6 publish no prompt-only call, so they
            // are offered only with a picture attached.
            reference_only_image_model("wan2.5-i2i", 3, mib(10)),
            image_model("wan2.5-t2i", 0, 0),
            image_model("wan2.2-t2i", 0, 0),
            image_model("wan2.1-t2i", 0, 0),
            reference_only_image_model("wanx2.1-imageedit", 1, mib(10)),
            image_model("wanx2.1-t2i", 0, 0),
            image_model("wanx2.0-t2i", 0, 0),
            image_model("z-image-turbo", 0, 0),
            // ---- video ----
            // wan3.0 is the all-in-one model: frames, references, 2-30 s.
            video_model(
                "wan3.0-video",
                video_spec(REFERENCED_VIDEO, VideoDuration::span(2, 30), 10, mib(20)),
            ),
            video_model(
                "wan2.7-t2v",
                video_spec(TEXT_TO_VIDEO, VideoDuration::span(2, 15), 0, 0),
            ),
            // wan2.7-i2v takes a first frame, optionally a last one, and takes
            // the frame from the picture rather than from a ratio.
            video_model(
                "wan2.7-i2v",
                video_spec_from_frame(KEYFRAMED_VIDEO, VideoDuration::span(2, 15), 2, mib(20)),
            ),
            video_model(
                "wan2.7-r2v",
                video_spec(REFERENCED_VIDEO, VideoDuration::span(2, 15), 5, mib(20)),
            ),
            video_model(
                "wan2.6-t2v",
                video_spec(TEXT_TO_VIDEO, VideoDuration::span(2, 15), 0, 0),
            ),
            video_model(
                "wan2.6-i2v",
                video_spec_from_frame(IMAGE_TO_VIDEO, VideoDuration::span(2, 15), 1, mib(20)),
            ),
            video_model(
                "wan2.6-r2v",
                video_spec(REFERENCED_VIDEO, VideoDuration::span(2, 10), 5, mib(20)),
            ),
            video_model(
                "wan2.5-t2v",
                video_spec(TEXT_TO_VIDEO, VideoDuration::choices([5, 10]), 0, 0),
            ),
            video_model(
                "wan2.5-i2v",
                video_spec_from_frame(IMAGE_TO_VIDEO, VideoDuration::choices([5, 10]), 1, mib(20)),
            ),
            video_model(
                "wan2.2-t2v",
                video_spec(TEXT_TO_VIDEO, VideoDuration::fixed(5), 0, 0),
            ),
            video_model(
                "wan2.2-i2v",
                video_spec_from_frame(IMAGE_TO_VIDEO, VideoDuration::fixed(5), 1, mib(10)),
            ),
            video_model(
                "wan2.2-kf2v",
                video_spec_from_frame(KEYFRAMED_VIDEO, VideoDuration::fixed(5), 2, mib(10)),
            ),
            video_model(
                "wanx2.1-kf2v",
                video_spec_from_frame(KEYFRAMED_VIDEO, VideoDuration::fixed(5), 2, mib(10)),
            ),
            video_model(
                "wanx2.1-t2v",
                video_spec(TEXT_TO_VIDEO, VideoDuration::fixed(5), 0, 0),
            ),
            // The turbo model publishes three lengths and the plus model one,
            // so the family cannot share a single span.
            video_model(
                "wanx2.1-i2v-turbo",
                video_spec_from_frame(
                    IMAGE_TO_VIDEO,
                    VideoDuration::choices([3, 4, 5]),
                    1,
                    mib(10),
                ),
            ),
            video_model(
                "wanx2.1-i2v",
                video_spec_from_frame(IMAGE_TO_VIDEO, VideoDuration::fixed(5), 1, mib(10)),
            ),
            video_model(
                "wanx2.1-vace",
                video_spec(REFERENCED_VIDEO, VideoDuration::fixed(5), 4, mib(10)),
            ),
        ],
    });
    &CATALOG
}
