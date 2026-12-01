//! The request body an Alibaba image protocol accepts, and the picture field
//! each input mode travels in.
//!
//! The field names here are the vendor's, spelled exactly as the API reference
//! publishes them. Renaming one is a protocol change, which is what the tests
//! under `tests/` hold the spelling to.

use serde_json::{json, Value};

use crate::ai::contracts::{ImageAspectRatio, MediaReference};

/// The edit function `wanx2.1-imageedit` runs when a description says what to
/// change. It has no documented default, and the endpoint refuses a request
/// without one.
const DESCRIPTION_EDIT_FUNCTION: &str = "description_edit";

/// One image submission: the AIGC path it posts to, whether that path needs the
/// asynchronous header, and the body it posts.
#[derive(Debug)]
pub(crate) struct ImageSubmission {
    pub path: &'static str,
    pub async_header: bool,
    pub body: Value,
}

/// qwen-image, wan2.7-image, wan2.6 and z-image: one `input.messages[]` whose
/// content is every picture, in the order they arrived, then the prompt. `size`
/// is the frame a prompt alone decides; an edit keeps the frame of the picture
/// it is given, so it asks for none.
pub(crate) fn messages(
    model: &str,
    references: &[MediaReference],
    prompt: &str,
    size: Option<&'static str>,
) -> Value {
    let mut content: Vec<Value> = references
        .iter()
        .map(|reference| json!({ "image": reference.as_location() }))
        .collect();
    content.push(json!({ "text": prompt }));
    let mut parameters = json!({ "n": 1, "prompt_extend": true, "watermark": false });
    if let Some(frame) = size {
        parameters["size"] = json!(frame);
    }
    json!({
        "model": model,
        "input": { "messages": [{ "role": "user", "content": content }] },
        "parameters": parameters
    })
}

/// wan2.5 and earlier text-to-image: the flat `input.prompt`, which is the only
/// picture-free field these legacy synthesis paths read.
pub(crate) fn legacy_prompt(model: &str, prompt: &str, size: &'static str) -> Value {
    json!({
        "model": model,
        "input": { "prompt": prompt },
        "parameters": { "size": size, "n": 1, "prompt_extend": true, "watermark": false }
    })
}

/// wan2.5-i2i-preview: `input.images[]` beside `input.prompt`. Every reference
/// travels, in the order the person attached them.
pub(crate) fn legacy_images(model: &str, references: &[MediaReference], prompt: &str) -> Value {
    json!({
        "model": model,
        "input": {
            "prompt": prompt,
            "images": references
                .iter()
                .map(MediaReference::as_location)
                .collect::<Vec<_>>()
        },
        "parameters": { "n": 1, "prompt_extend": true, "watermark": false }
    })
}

/// wanx2.1-imageedit: the one `input.base_image_url` it changes. This protocol
/// publishes no `size` — the picture decides the resolution — and no prompt
/// expansion, so neither is asked for.
pub(crate) fn legacy_base_image(model: &str, reference: &MediaReference, prompt: &str) -> Value {
    json!({
        "model": model,
        "input": {
            "function": DESCRIPTION_EDIT_FUNCTION,
            "prompt": prompt,
            "base_image_url": reference.as_location()
        },
        "parameters": { "n": 1, "watermark": false }
    })
}

/// The literal `宽*高` a `parameters.size` takes. The message and asynchronous
/// generation models publish this range, so the request keeps the exact frame
/// the person chose.
pub(crate) fn image_size(ratio: ImageAspectRatio) -> &'static str {
    match ratio {
        ImageAspectRatio::Square => "1328*1328",
        ImageAspectRatio::Landscape => "1536*1024",
        ImageAspectRatio::Portrait => "1024*1536",
        ImageAspectRatio::Widescreen => "1920*1080",
        ImageAspectRatio::Vertical => "1080*1920",
    }
}

/// The frame the legacy `text2image/image-synthesis` models take. They publish
/// their own windows rather than the message models' sizes: wan2.5 bounds the
/// total pixels to 1280*1280..=1440*1440, and wan2.2, wan2.1 and wanx2.x bound
/// every edge to 512..=1440, so the 1920*1080 the newer models accept is a
/// request they reject. Both windows hold these five pairs.
pub(crate) fn legacy_image_size(ratio: ImageAspectRatio) -> &'static str {
    match ratio {
        ImageAspectRatio::Square => "1440*1440",
        ImageAspectRatio::Landscape => "1440*960",
        ImageAspectRatio::Portrait => "960*1440",
        ImageAspectRatio::Widescreen => "1440*810",
        ImageAspectRatio::Vertical => "810*1440",
    }
}
