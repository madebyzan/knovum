use super::MASK_GRID;
use image::{Rgb, RgbImage};
use knovum_inference_contracts::image_spec::{MOBILE_SAM_LONGEST_EDGE, SAM2_EDGE};

/// SAM 1's longest-edge resize, rounded exactly like the reference implementation.
pub(super) fn preprocess_shape(height: u32, width: u32) -> (u32, u32) {
    let scale = f64::from(MOBILE_SAM_LONGEST_EDGE) / f64::from(height.max(width));
    (
        (f64::from(height) * scale + 0.5) as u32,
        (f64::from(width) * scale + 0.5) as u32,
    )
}

/// Scales source-pixel prompt coordinates into SAM 1's resized frame and appends the padding
/// point the traced decoder requires: coordinate `(0, 0)` with the ignore label `-1`.
pub(super) fn sam1_prompt(
    coords: Vec<f32>,
    mut labels: Vec<f32>,
    (height, width): (u32, u32),
) -> (Vec<f32>, Vec<f32>) {
    let (new_height, new_width) = preprocess_shape(height, width);
    let (x_scale, y_scale) = (
        new_width as f32 / width as f32,
        new_height as f32 / height as f32,
    );
    let mut scaled = Vec::with_capacity(coords.len() + 2);
    for (index, value) in coords.iter().enumerate() {
        scaled.push(value * if index % 2 == 0 { x_scale } else { y_scale });
    }
    scaled.extend([0.0, 0.0]);
    labels.push(-1.0);
    (scaled, labels)
}

/// Scales source-pixel prompt coordinates into SAM 2.1's stretched square.
pub(super) fn sam2_coords(coords: Vec<f32>, (height, width): (u32, u32)) -> Vec<f32> {
    let (x_scale, y_scale) = (
        SAM2_EDGE as f32 / width as f32,
        SAM2_EDGE as f32 / height as f32,
    );
    coords
        .iter()
        .enumerate()
        .map(|(index, value)| value * if index % 2 == 0 { x_scale } else { y_scale })
        .collect()
}

/// SAM 1's export froze the aspect ratio of its high-resolution output, so the low-resolution
/// logits get the reference postprocess instead: bilinear upscale to the padded square, crop away
/// the bottom-right padding, then resample to the requested resolution.
pub(super) fn sam1_postprocess(masks: &[f32], resized: (u32, u32), target: (u32, u32)) -> Vec<f32> {
    let upscaled = resize_logits(
        masks,
        (MASK_GRID as u32, MASK_GRID as u32),
        (MOBILE_SAM_LONGEST_EDGE, MOBILE_SAM_LONGEST_EDGE),
    );
    let stride = MOBILE_SAM_LONGEST_EDGE as usize;
    let cropped = upscaled
        .chunks(stride)
        .take(resized.0 as usize)
        .flat_map(|row| row[..resized.1 as usize].to_vec())
        .collect::<Vec<_>>();
    resize_logits(&cropped, resized, target)
}

pub(super) fn rgb_image(shape: [u32; 4], image: &[u8]) -> RgbImage {
    let [_, _, height, width] = shape;
    let plane = (width * height) as usize;
    RgbImage::from_fn(width, height, |x, y| {
        let index = (y * width + x) as usize;
        Rgb([image[index], image[plane + index], image[2 * plane + index]])
    })
}

/// Bilinear resample of one logits mask; `(height, width)` on both sides. The `image` crate's
/// resizer clamps `f32` to `[0, 1]`, which would destroy unbounded logits, so mask resampling
/// follows OpenCV's `INTER_LINEAR` convention here: half-pixel centres and clamped edges.
pub(super) fn resize_logits(mask: &[f32], source: (u32, u32), target: (u32, u32)) -> Vec<f32> {
    let (source_height, source_width) = (source.0 as usize, source.1 as usize);
    let ratios = (
        source.0 as f32 / target.0 as f32,
        source.1 as f32 / target.1 as f32,
    );
    let axis = |index: u32, ratio: f32, limit: usize| {
        let position = ((index as f32 + 0.5) * ratio - 0.5).clamp(0.0, limit as f32 - 1.0);
        let low = position as usize;
        (low, (limit - 1).min(low + 1), position - low as f32)
    };
    let mut resized = Vec::with_capacity(target.0 as usize * target.1 as usize);
    for y in 0..target.0 {
        let (top, bottom, fy) = axis(y, ratios.0, source_height);
        for x in 0..target.1 {
            let (left, right, fx) = axis(x, ratios.1, source_width);
            let blend = |row: usize| {
                mask[row * source_width + left] * (1.0 - fx) + mask[row * source_width + right] * fx
            };
            resized.push(blend(top) * (1.0 - fy) + blend(bottom) * fy);
        }
    }
    resized
}
