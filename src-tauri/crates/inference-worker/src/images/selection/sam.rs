use super::{
    postprocess::{
        preprocess_shape, resize_logits, rgb_image, sam1_postprocess, sam1_prompt, sam2_coords,
    },
    DecodedPrompt, GRID_PIXELS, MASK_GRID,
};
use image::imageops::{self, FilterType};
use knovum_inference_contracts::image_spec::{SAM2_EDGE, SAM2_STANDARDIZATION};
use ort::{
    session::{RunOptions, Session, SessionOutputs},
    value::{Tensor, TensorRef},
};

/// Frozen embedding shapes, in decoder input order per family.
const SAM1_EMBEDDINGS: [&[i64]; 1] = [&[1, 256, 64, 64]];
const SAM2_EMBEDDINGS: [&[i64]; 3] = [&[1, 256, 64, 64], &[1, 32, 256, 256], &[1, 64, 128, 128]];

/// The MobileSAM encoder reads raw 0-255 pixels in the resized longest-edge frame and pads and
/// normalizes them itself.
pub(super) fn encode_sam1(
    encoder: &mut Session,
    shape: [u32; 4],
    image: &[u8],
    options: &RunOptions,
) -> Result<Vec<Vec<f32>>, String> {
    let [_, _, height, width] = shape;
    let (new_height, new_width) = preprocess_shape(height, width);
    let resized = imageops::resize(
        &rgb_image(shape, image),
        new_width,
        new_height,
        FilterType::Triangle,
    );
    let tensor = Tensor::from_array((
        [new_height as usize, new_width as usize, 3],
        resized
            .into_raw()
            .into_iter()
            .map(f32::from)
            .collect::<Vec<_>>(),
    ))
    .map_err(|error| format!("invalid_input: {error}"))?;
    let encoded = encoder
        .run_with_options(ort::inputs!["input_image" => tensor], options)
        .map_err(|error| format!("invalid_output: {error}"))?;
    extract_embeddings(&encoded, &["image_embeddings"], &SAM1_EMBEDDINGS)
}

/// The SAM 2.1 encoder reads a stretched, unit-scaled, ImageNet-standardized square.
pub(super) fn encode_sam2(
    encoder: &mut Session,
    shape: [u32; 4],
    image: &[u8],
    options: &RunOptions,
) -> Result<Vec<Vec<f32>>, String> {
    let resized = imageops::resize(
        &rgb_image(shape, image),
        SAM2_EDGE,
        SAM2_EDGE,
        FilterType::Triangle,
    );
    let pixels = resized.as_raw();
    let tensor = Tensor::from_array((
        [1usize, 3, SAM2_EDGE as usize, SAM2_EDGE as usize],
        (0..3)
            .flat_map(|channel| {
                pixels
                    .as_chunks::<3>()
                    .0
                    .iter()
                    .map(move |pixel| SAM2_STANDARDIZATION.apply(channel, pixel[channel]))
            })
            .collect::<Vec<_>>(),
    ))
    .map_err(|error| format!("invalid_input: {error}"))?;
    let encoded = encoder
        .run_with_options(ort::inputs!["image" => tensor], options)
        .map_err(|error| format!("invalid_output: {error}"))?;
    extract_embeddings(
        &encoded,
        &["image_embed", "high_res_feats_0", "high_res_feats_1"],
        &SAM2_EMBEDDINGS,
    )
}

/// SAM 1's export froze the aspect ratio of its high-resolution output, so the low-resolution
/// logits get the reference postprocess instead: bilinear upscale to the padded square, crop away
/// the padding, then resample to the requested resolution.
pub(super) fn decode_sam1(
    decoder: &mut Session,
    embeddings: &[Vec<f32>],
    coords: Vec<f32>,
    labels: Vec<f32>,
    source: (u32, u32),
    target: (u32, u32),
    options: &RunOptions,
) -> Result<DecodedPrompt, String> {
    let (coords, labels) = sam1_prompt(coords, labels, source);
    let count = labels.len();
    let embeddings = embedding(&embeddings[0], SAM1_EMBEDDINGS[0])?;
    let coords = tensor([1usize, count, 2], coords)?;
    let labels = tensor([1usize, count], labels)?;
    let mask_input = tensor(
        [1usize, 1, MASK_GRID, MASK_GRID],
        vec![0.0_f32; GRID_PIXELS],
    )?;
    let has_mask_input = tensor([1usize], vec![0.0_f32])?;
    let orig_im_size = tensor([2usize], vec![source.0 as f32, source.1 as f32])?;
    let decoded = decoder
        .run_with_options(
            ort::inputs![
                "image_embeddings" => embeddings,
                "point_coords" => coords,
                "point_labels" => labels,
                "mask_input" => mask_input,
                "has_mask_input" => has_mask_input,
                "orig_im_size" => orig_im_size,
            ],
            options,
        )
        .map_err(|error| format!("invalid_output: {error}"))?;
    let (masks, scores) = extract_masks(&decoded, "low_res_masks", [1, 1], 1)?;
    let logits = sam1_postprocess(masks, preprocess_shape(source.0, source.1), target);
    Ok(DecodedPrompt {
        logits,
        score: scores[0],
    })
}

/// SAM 2.1 scores three candidate masks over the 256² grid; the strongest becomes the prompt.
pub(super) fn decode_sam2(
    decoder: &mut Session,
    embeddings: &[Vec<f32>],
    coords: Vec<f32>,
    labels: Vec<f32>,
    source: (u32, u32),
    target: (u32, u32),
    options: &RunOptions,
) -> Result<DecodedPrompt, String> {
    let coords = sam2_coords(coords, source);
    let count = labels.len();
    let image_embed = embedding(&embeddings[0], SAM2_EMBEDDINGS[0])?;
    let feats0 = embedding(&embeddings[1], SAM2_EMBEDDINGS[1])?;
    let feats1 = embedding(&embeddings[2], SAM2_EMBEDDINGS[2])?;
    let coords = tensor([1usize, count, 2], coords)?;
    let labels = tensor([1usize, count], labels)?;
    let mask_input = tensor(
        [1usize, 1, MASK_GRID, MASK_GRID],
        vec![0.0_f32; GRID_PIXELS],
    )?;
    let has_mask_input = tensor([1usize], vec![0.0_f32])?;
    let decoded = decoder
        .run_with_options(
            ort::inputs![
                "image_embed" => image_embed,
                "high_res_feats_0" => feats0,
                "high_res_feats_1" => feats1,
                "point_coords" => coords,
                "point_labels" => labels,
                "mask_input" => mask_input,
                "has_mask_input" => has_mask_input,
            ],
            options,
        )
        .map_err(|error| format!("invalid_output: {error}"))?;
    let (masks, scores) = extract_masks(&decoded, "masks", [1, 3], 3)?;
    let best = (1..3).fold(0, |best, index| {
        if scores[index] > scores[best] {
            index
        } else {
            best
        }
    });
    let logits = resize_logits(
        &masks[best * GRID_PIXELS..(best + 1) * GRID_PIXELS],
        (MASK_GRID as u32, MASK_GRID as u32),
        target,
    );
    Ok(DecodedPrompt {
        logits,
        score: scores[best],
    })
}

fn tensor<const N: usize>(shape: [usize; N], values: Vec<f32>) -> Result<Tensor<f32>, String> {
    Tensor::from_array((shape, values)).map_err(|error| format!("invalid_input: {error}"))
}

fn embedding<'a>(values: &'a [f32], shape: &[i64]) -> Result<TensorRef<'a, f32>, String> {
    TensorRef::from_array_view((shape.to_vec(), values))
        .map_err(|error| format!("invalid_input: {error}"))
}

fn extract_embeddings(
    encoded: &SessionOutputs<'_>,
    names: &[&str],
    shapes: &[&[i64]],
) -> Result<Vec<Vec<f32>>, String> {
    names
        .iter()
        .zip(shapes)
        .map(|(name, expected)| {
            let (actual, values) = encoded[*name]
                .try_extract_tensor::<f32>()
                .map_err(|error| format!("invalid_output: {error}"))?;
            if actual.as_ref() != *expected || values.iter().any(|value| !value.is_finite()) {
                return Err("invalid_output: selection encoding differs".into());
            }
            Ok(values.to_vec())
        })
        .collect()
}

/// Reads the decoder's `count` candidate masks over the 256² grid plus their IoU scores.
fn extract_masks<'outputs, 'res>(
    decoded: &'outputs SessionOutputs<'res>,
    name: &str,
    score_shape: [i64; 2],
    count: usize,
) -> Result<(&'outputs [f32], &'outputs [f32]), String> {
    let (mask_shape, masks) = decoded[name]
        .try_extract_tensor::<f32>()
        .map_err(|error| format!("invalid_output: {error}"))?;
    let (actual_scores, scores) = decoded["iou_predictions"]
        .try_extract_tensor::<f32>()
        .map_err(|error| format!("invalid_output: {error}"))?;
    if mask_shape.as_ref() != [1, count as i64, MASK_GRID as i64, MASK_GRID as i64]
        || actual_scores.as_ref() != score_shape
        || masks.iter().chain(scores).any(|value| !value.is_finite())
    {
        return Err("invalid_output: selection output differs".into());
    }
    Ok((masks, scores))
}
