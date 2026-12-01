//! Baidu Qianfan image models. Facts are read from `cloud.baidu.com/doc/qianfan`
//! and `cloud.baidu.com/doc/qianfan-api` - the 通用图像生成 reference, the 模型列表
//! and the V2 capability index - as of 2026-11-29.
//!
//! Text-to-image only, for two reasons. Qianfan's picture-conditioned work runs
//! through endpoints Knovum's OpenAI-compatible adapter does not call -
//! `/v2/images/edits` for `ernie-irag-edit` and `qwen-image-edit`, and the async
//! `/beta/image/qianfan-image-v1` task API for `v3-base` - and its many video
//! task APIs have no adapter here at all, which is why the provider descriptor
//! declares image generation and no video.

use super::{
    all_image_ratios, CatalogCell, CataloguedModel, VendorCatalog, IMAGE, TEXT_VISION_IMAGE,
};
use crate::ai::models::spec::{ImageModelSpec, ModelSpec};

/// `/v2/images/generations` takes a prompt and a `size` between 512x512 and
/// 2048x2048, and no picture: image input belongs to the edit and task APIs.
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
        // `/v2/images/generations` with a prompt and the `size` the adapter
        // derives from the frame asked for. No video endpoint is implemented.
        protocol: ModelSpec::protocol(
            TEXT_VISION_IMAGE,
            Some(ImageModelSpec::prompt_only(all_image_ratios())),
            None,
        ),
        models: vec![
            // The three ids the generation reference names per field, plus the
            // preset service the 模型列表 lists.
            //
            // This pattern also reaches `qwen-image-edit`, which Qianfan serves
            // from `/v2/images/edits`; both are prompt-only here because that is
            // the only request the adapter can make.
            image("qwen-image"),
            image("flux.1-schnell"),
            image("ernie-image"),
            image("musesteamer-air-image"),
        ],
    });
    &CATALOG
}
