use crate::ai::contracts::{ImageInputMode, ImageModelSpec};

const INLINE_REFERENCE_BYTES: usize = 8 * 1024 * 1024;
const GEMINI_REFERENCE_BYTES: usize = 7 * 1024 * 1024;
const DASHSCOPE_REFERENCE_BYTES: usize = INLINE_REFERENCE_BYTES;
const GROK_REFERENCE_BYTES: usize = INLINE_REFERENCE_BYTES;
const OPENAI_RATIOS: &[&str] = &["1:1", "3:2", "2:3"];
const OPENAI_COMPATIBLE_RATIOS: &[&str] = &["1:1", "3:2", "2:3", "16:9", "9:16"];
const DASHSCOPE_IMAGE_RATIOS: &[&str] =
    &["1:1", "3:2", "2:3", "16:9", "9:16", "4:3", "3:4"];

fn spec(
    input_modes: &[ImageInputMode],
    max_reference_images: u8,
    max_bytes_per_image: usize,
) -> ImageModelSpec {
    ImageModelSpec::new(input_modes.to_vec(), max_reference_images, max_bytes_per_image)
}

fn text_only() -> ImageModelSpec {
    spec(&[ImageInputMode::TextToImage], 0, 0)
}

fn text_and_single_edit(max_bytes: usize) -> ImageModelSpec {
    spec(
        &[ImageInputMode::TextToImage, ImageInputMode::ImageToImage],
        1,
        max_bytes,
    )
}

fn text_and_multi_edit(max_bytes: usize, max_images: u8) -> ImageModelSpec {
    spec(
        &[
            ImageInputMode::TextToImage,
            ImageInputMode::ImageToImage,
            ImageInputMode::MultiReference,
        ],
        max_images,
        max_bytes,
    )
}

fn ratios(values: &[&str]) -> Vec<String> {
    values.iter().map(|value| (*value).to_owned()).collect()
}

/// Image capabilities are registered against exact model IDs and the operations
/// implemented by this repository's adapter. An upstream model supporting more
/// inputs does not imply that this adapter implements those inputs.
pub fn image(provider: &str, model: &str) -> Option<ImageModelSpec> {
    match provider {
        "openai" => openai(model),
        "siliconflow" => siliconflow(model),
        "grok" => grok(model),
        "doubao" => doubao(model),
        "openrouter" => openrouter(model),
        "dashscope" => dashscope(model),
        "gemini" => gemini(model),
        "kling" => kling(model),
        "minimax" => minimax(model),
        // These adapters have no verified exact-model image catalog yet.
        _ => None,
    }
}

fn openai(model: &str) -> Option<ImageModelSpec> {
    const MODELS: &[&str] = &[
        "gpt-image-1-mini",
        "gpt-image-1.5",
        "gpt-image-2",
        "gpt-image-2-2026-04-21",
        "gpt-image-2.5-sunburst",
        "gpt-image-2.5-sunburst-2026-09-08",
        "gpt-image-2.5-flare",
        "gpt-image-2.5-flare-2026-09-08",
        "gpt-image-2.6-sunburst",
        "gpt-image-2.6-flare",
    ];
    if !MODELS.contains(&model) {
        return None;
    }
    Some(
        text_and_multi_edit(20 * 1024 * 1024, 16)
            .with_aspect_ratios(ratios(OPENAI_RATIOS)),
    )
}

fn grok(model: &str) -> Option<ImageModelSpec> {
    (model == "grok-imagine-image-2.0").then(|| {
        text_and_single_edit(GROK_REFERENCE_BYTES).with_aspect_ratios(ratios(&[
            "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3",
        ]))
    })
}

fn doubao(model: &str) -> Option<ImageModelSpec> {
    const MODELS: &[&str] = &[
        "doubao-seedream-5-5-261028",
        "doubao-seedream-5-0-pro-260628",
        "doubao-seedream-5-0-flash-260915",
        "doubao-seedream-4-0-260415",
        "doubao-seedream-4-0-20260415",
    ];
    let max_references = match model {
        "doubao-seedream-5-5-261028"
        | "doubao-seedream-5-0-pro-260628"
        | "doubao-seedream-5-0-flash-260915" => Some(10),
        "doubao-seedream-4-0-260415" | "doubao-seedream-4-0-20260415" => Some(14),
        _ => None,
    };
    if let Some(max_references) = max_references.filter(|_| MODELS.contains(&model)) {
        Some(
            text_and_multi_edit(INLINE_REFERENCE_BYTES, max_references)
                .with_aspect_ratios(ratios(OPENAI_COMPATIBLE_RATIOS)),
        )
    } else if model == "doubao-seedream-3-0-t2i-250415" {
        Some(text_only())
    } else {
        None
    }
}

fn openrouter(model: &str) -> Option<ImageModelSpec> {
    const MODELS: &[&str] = &[
        "openai/gpt-image-2",
        "openai/gpt-image-2-2026-04-21",
        "openai/gpt-image-2.5-sunburst",
        "openai/gpt-image-2.5-sunburst-2026-09-08",
        "openai/gpt-image-2.5-flare",
        "openai/gpt-image-2.5-flare-2026-09-08",
        "openai/gpt-image-2.6-sunburst",
        "openai/gpt-image-2.6-flare",
        "google/gemini-3.1-flash-image",
        "google/gemini-3.1-flash-lite-image",
        "google/gemini-3-pro-image",
        "google/gemini-nano-banana-2.1",
        "bytedance-seed/seedream-5-5-261028",
        "bytedance-seed/seedream-5-0-pro-260628",
        "black-forest-labs/flux.2-pro",
        "black-forest-labs/flux.2-max",
        "black-forest-labs/flux.2-flex",
        "black-forest-labs/flux.2-klein-4b",
    ];
    MODELS
        .contains(&model)
        .then(|| text_and_single_edit(INLINE_REFERENCE_BYTES))
}

fn siliconflow(model: &str) -> Option<ImageModelSpec> {
    matches!(
        model,
        "Qwen/Qwen-Image-Edit" | "Qwen/Qwen-Image-Edit-2509"
    )
    .then(|| {
        spec(&[ImageInputMode::ImageToImage], 1, INLINE_REFERENCE_BYTES)
            .with_aspect_ratios(ratios(OPENAI_COMPATIBLE_RATIOS))
    })
}

fn dashscope(model: &str) -> Option<ImageModelSpec> {
    const TEXT_AND_EDIT: &[&str] = &[
        "qwen-image-3.0-pro",
        "qwen-image-3.0",
        "qwen-image-2.0-pro",
        "qwen-image-2.0-pro-2026-06-22",
        "qwen-image-2.0-pro-2026-04-22",
        "qwen-image-2.0-pro-2026-03-03",
        "qwen-image-2.0",
        "qwen-image-2.0-2026-03-03",
        "wan2.7-image-pro",
        "wan2.7-image",
        "wan2.6-t2i",
        "wan2.6-image",
    ];
    const TEXT_ONLY: &[&str] = &[
        "wan2.5-t2i-preview",
        "wan2.2-t2i-plus",
        "wan2.2-t2i-flash",
        "wan2.1-t2i-plus",
        "wan2.1-t2i-turbo",
        "z-image-turbo",
    ];
    const EDIT_ONLY: &[&str] = &["wan2.5-i2i-preview", "wanx2.1-imageedit"];

    if TEXT_AND_EDIT.contains(&model) {
        Some(
            text_and_single_edit(DASHSCOPE_REFERENCE_BYTES)
                .with_aspect_ratios(ratios(DASHSCOPE_IMAGE_RATIOS)),
        )
    } else if TEXT_ONLY.contains(&model) {
        Some(text_only())
    } else if EDIT_ONLY.contains(&model) {
        Some(spec(
            &[ImageInputMode::ImageToImage],
            1,
            DASHSCOPE_REFERENCE_BYTES,
        ))
    } else {
        None
    }
}

fn gemini(model: &str) -> Option<ImageModelSpec> {
    const MULTIMODAL_IMAGE_MODELS: &[&str] = &[
        "gemini-3.1-flash-image",
        "gemini-3.1-flash-lite-image",
        "gemini-3-pro-image",
    ];
    MULTIMODAL_IMAGE_MODELS.contains(&model).then(|| {
        // The adapter uploads every image supplied by Knovum. Until the
        // provider-specific per-model limits are encoded, allow only one
        // reference image rather than extrapolating a larger upstream limit.
        text_and_single_edit(GEMINI_REFERENCE_BYTES)
    })
}

fn minimax(model: &str) -> Option<ImageModelSpec> {
    const RATIOS: &[&str] = &[
        "1:1", "16:9", "4:3", "3:2", "2:3", "3:4", "9:16", "21:9",
    ];
    matches!(model, "image-01" | "image-01-live").then(|| {
        text_only().with_aspect_ratios(RATIOS.iter().map(|ratio| (*ratio).to_owned()).collect())
    })
}

fn kling(model: &str) -> Option<ImageModelSpec> {
    matches!(model, "kling-image-o1" | "kling-v3-omni")
        .then(|| {
            text_and_single_edit(INLINE_REFERENCE_BYTES).with_aspect_ratios(ratios(&[
                "1:1", "9:16", "16:9", "4:3", "3:4", "3:2", "2:3",
            ]))
        })
}
