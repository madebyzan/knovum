//! The parameters of the two media generation Actions.
//!
//! The frames and the input modes are the contract vocabulary in
//! `ai::contracts`: an Action offers them, a model's spec says which of them
//! that model honours, and the shared capability refuses the rest.

use std::sync::LazyLock;

use schemars::{schema_for, JsonSchema};
use serde::Deserialize;
use serde_json::Value;

use knovum_ai::contracts::{ImageAspectRatio, VideoAspectRatio, VideoInputMode};

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ImageParameters {
    #[schemars(length(min = 1, max = 512))]
    title: String,
    #[serde(default)]
    #[schemars(length(min = 1, max = 4_000))]
    prompt: Option<String>,
    aspect_ratio: ImageAspectRatio,
    /// Optional resolution tier published by the chosen model's registry spec (e.g. `1K`, `2K`, `4K`).
    #[serde(default)]
    #[schemars(length(min = 1, max = 32))]
    resolution: Option<String>,
    /// Optional quality tier published by the chosen model's registry spec (e.g. `low`, `medium`, `high`).
    #[serde(default)]
    #[schemars(length(min = 1, max = 32))]
    quality: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct VideoParameters {
    #[schemars(length(min = 1, max = 512))]
    title: String,
    #[schemars(length(min = 1))]
    prompt: String,
    /// What the model generates from: a prompt, a first frame, both ends of the
    /// clip, or a set of reference images. Each is a distinct request.
    input_mode: VideoInputMode,
    aspect_ratio: VideoAspectRatio,
    /// The envelope every catalogued model's lengths fall inside. Which lengths
    /// one model generates is that model's own spec, checked before anything is
    /// uploaded, so the Action does not repeat a per-model list here.
    #[schemars(range(min = 1, max = 120))]
    duration_seconds: u16,
    /// Optional resolution tier published by the chosen model's registry spec (e.g. `720p`, `1080p`, `4K`).
    #[serde(default)]
    #[schemars(length(min = 1, max = 32))]
    resolution: Option<String>,
    /// Optional synchronized audio toggle for models whose spec declares `audioMode: "optional"`.
    #[serde(default)]
    audio: Option<bool>,
}

pub(crate) fn image() -> &'static Value {
    static SCHEMA: LazyLock<Value> = LazyLock::new(|| {
        serde_json::to_value(schema_for!(ImageParameters))
            .expect("Space Action schema must serialize")
    });
    &SCHEMA
}

pub(crate) fn video() -> &'static Value {
    static SCHEMA: LazyLock<Value> = LazyLock::new(|| {
        serde_json::to_value(schema_for!(VideoParameters))
            .expect("Space Action schema must serialize")
    });
    &SCHEMA
}
