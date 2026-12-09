use crate::spaces::derivation::image_operations::contracts::ImageTransformParameters;
use serde_json::Value;
use std::sync::LazyLock;

pub(in crate::spaces::actions::catalog) fn image_transform() -> &'static Value {
    static SCHEMA: LazyLock<Value> = LazyLock::new(|| {
        serde_json::to_value(schemars::schema_for!(ImageTransformParameters))
            .expect("Image Action schema must serialize")
    });
    &SCHEMA
}
