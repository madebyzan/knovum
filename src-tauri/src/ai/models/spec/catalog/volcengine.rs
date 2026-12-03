//! Volcengine Ark (Doubao): Seedance video and Seedream image models. Facts are
//! read from `docs.volcengine.com/docs/zh/ark` - the video task API, the image
//! generation API, the model list and the deprecation notice. The Seedance
//! 1.0/1.5 batches (EOS 2026-05-11 through 2026-11-24) and the retired Seedream
//! 3.0, 4.5 and 5.0-lite snapshots are not catalogued.

use super::{
    all_image_ratios, mib, video_spec, video_spec_from_frame, CatalogCell, CataloguedModel,
    VendorCatalog, IMAGE, IMAGE_TO_VIDEO, REFERENCED_VIDEO, TEXT_VISION_MEDIA, VIDEO,
};
use crate::ai::models::spec::{ImageModelSpec, ModelSpec, VideoDuration, VideoModelSpec};

/// Seedream reads pictures in `image`, as a string for one picture or an array
/// of strings for several. Sizes are a tier or an explicit `宽x高` whose ratio
/// may range from 1:16 to 16:1, so every frame the product offers fits.
fn image_model(pattern: &'static str, max_reference_images: u8) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(
            IMAGE,
            Some(ImageModelSpec::with_references(
                max_reference_images,
                mib(30),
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
        // An identifier the catalog does not list still reaches
        // `/images/generations` and `/contents/generations/tasks`. The image
        // adapter takes one reference inside the shared 8 MiB inline budget,
        // and the video adapter sends a picture with no `role`, which Ark reads
        // as a first frame, and no `duration`, so Ark picks one: 4-15 s is the
        // span every current Seedance series documents.
        protocol: ModelSpec::protocol(
            TEXT_VISION_MEDIA,
            Some(ImageModelSpec::with_references(
                1,
                mib(8),
                all_image_ratios(),
            )),
            Some(video_spec_from_frame(
                IMAGE_TO_VIDEO,
                VideoDuration::span(4, 15),
                1,
                mib(30),
            )),
        ),
        models: vec![
            // ---- video ----
            // Seedance 2.5 accepts `ratio` only as `adaptive` once a
            // `first_frame` or `last_frame` picture is present, so the picture
            // decides the frame. An omni-reference set travels as `content[]`
            // items carrying `role: "reference_image"`.
            video_model(
                "doubao-seedance-2-5",
                video_spec_from_frame(REFERENCED_VIDEO, VideoDuration::span(4, 30), 30, mib(30)),
            ),
            video_model(
                "doubao-seedance-2-5-flash",
                video_spec_from_frame(REFERENCED_VIDEO, VideoDuration::span(4, 30), 10, mib(30)),
            ),
            // The 2.0 series keeps `ratio` free alongside first and last frames,
            // so a requested frame is honoured in every mode. One pattern covers
            // `-260128`, `-fast-260128` and `-mini-260615`, which share this
            // contract and differ only in the resolutions they render.
            video_model(
                "doubao-seedance-2-0",
                video_spec(REFERENCED_VIDEO, VideoDuration::span(4, 15), 9, mib(30)),
            ),
            // ---- image ----
            image_model("doubao-seedream-5-5", 10),
            // Named separately rather than by the `doubao-seedream-5-0` family
            // prefix, which would also cover the retired `-lite-260128` and
            // `-260128` snapshots.
            image_model("doubao-seedream-5-0-pro", 10),
            image_model("doubao-seedream-5-0-flash", 10),
            // Ark documents `-20260415` as an alias of `-260415`; the family
            // prefix is left alone because it would also cover the retired
            // `doubao-seedream-4-0-250828`.
            image_model("doubao-seedream-4-0-260415", 14),
            image_model("doubao-seedream-4-0-20260415", 14),
        ],
    });
    &CATALOG
}
