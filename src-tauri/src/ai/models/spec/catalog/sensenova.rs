//! SenseNova 商汤 image models. Facts are read from `platform.sensenova.cn/docs`
//! (the model overview and the 同步图片生成 and 同步图片编辑 references served from
//! `token.sensenova.cn/v1`) as of 2026-11-29.
//!
//! Text-to-image only. The same model also answers `/v1/images/edits` with up to
//! five reference pictures, but that is a different endpoint and
//! `image_references::ReferenceApi::for_provider` names no shape for SenseNova,
//! so the adapter has no field to put a picture in. SenseNova documents no video
//! generation API at all.

use super::{
    all_image_ratios, CatalogCell, CataloguedModel, VendorCatalog, IMAGE, TEXT_VISION_IMAGE,
};
use crate::ai::models::spec::{ImageModelSpec, ModelSpec};

/// `size` takes any width and height that are multiples of 32 between 512 and
/// 4096, inside a 3:1 ratio, and the recommended list names every frame the
/// product offers.
fn image(pattern: &'static str) -> CataloguedModel {
    CataloguedModel {
        pattern,
        spec: ModelSpec::catalog(
            IMAGE,
            Some(ImageModelSpec::prompt_only(all_image_ratios())),
            None,
        ),
    }
}

pub(super) fn catalog() -> &'static VendorCatalog {
    static CATALOG: CatalogCell = CatalogCell::new(|| VendorCatalog {
        // An identifier the catalog does not list still reaches
        // `/v1/images/generations` with a prompt and a `size`. No video endpoint
        // exists to fall back on.
        protocol: ModelSpec::protocol(
            TEXT_VISION_IMAGE,
            Some(ImageModelSpec::prompt_only(all_image_ratios())),
            None,
        ),
        models: vec![image("sensenova-u1.6-lite")],
    });
    &CATALOG
}
