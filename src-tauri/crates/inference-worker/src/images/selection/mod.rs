mod postprocess;
mod sam;

#[cfg(test)]
use postprocess::{preprocess_shape, resize_logits, sam1_prompt, sam2_coords};

use super::{prompts, session};
use crate::cancellation::Cancellation;
use knovum_inference_contracts::image_compute::{ImageSelectionPoint, ImageSelectionRect};
use ort::session::Session;
use std::path::Path;

/// Both families score masks over a 256² logits grid.
const MASK_GRID: usize = 256;
const GRID_PIXELS: usize = MASK_GRID * MASK_GRID;

/// One decoded prompt: the mask logits at the requested resolution and the decoder's IoU score.
/// Logits are kept unthresholded so callers that need a stability score can re-threshold the same
/// pass.
pub(super) struct DecodedPrompt {
    logits: Vec<f32>,
    pub(super) score: f32,
}

impl DecodedPrompt {
    /// Thresholds the mask; logits above `threshold` are inside it.
    pub(super) fn mask(&self, threshold: f32) -> impl Iterator<Item = bool> + '_ {
        self.logits.iter().map(move |value| *value > threshold)
    }

    /// The decoder's belief that each pixel is inside, as `[0, 255]` coverage. The logits were
    /// resampled bilinearly before this, so the edge is the decoder's own soft transition rather
    /// than a staircase cut at the threshold; `128` is exactly the decision boundary.
    fn coverage(&self) -> impl Iterator<Item = u8> + '_ {
        self.logits
            .iter()
            .map(|logit| (255.0 / (1.0 + (-logit).exp())).round() as u8)
    }
}

/// Which frozen decoder contract the loaded pair speaks.
#[derive(Clone, Copy)]
enum Family {
    /// MobileSAM: SAM 1's decoder, with a padding prompt point and low-resolution postprocess.
    Sam1,
    /// SAM 2.1: three scored candidate masks over a stretched square.
    Sam2,
}

pub(super) struct Selection {
    family: Family,
    encoder: Session,
    decoder: Session,
    /// Identity, source shape, and the embeddings in decoder input order.
    encoding: Option<(String, [u32; 4], Vec<Vec<f32>>)>,
}

impl Selection {
    pub(super) fn new(directory: &Path, quality: bool, threads: u8) -> Result<Self, String> {
        if quality {
            Ok(Self {
                family: Family::Sam2,
                encoder: session::load(
                    &directory.join("sam2.1_hiera_tiny.encoder.onnx"),
                    threads,
                    &["image"],
                    &["image_embed", "high_res_feats_0", "high_res_feats_1"],
                )?,
                decoder: session::load(
                    &directory.join("sam2.1_hiera_tiny.decoder.onnx"),
                    threads,
                    &[
                        "image_embed",
                        "high_res_feats_0",
                        "high_res_feats_1",
                        "point_coords",
                        "point_labels",
                        "mask_input",
                        "has_mask_input",
                    ],
                    &["masks", "iou_predictions"],
                )?,
                encoding: None,
            })
        } else {
            Ok(Self {
                family: Family::Sam1,
                encoder: session::load(
                    &directory.join("mobile_sam.encoder.onnx"),
                    threads,
                    &["input_image"],
                    &["image_embeddings"],
                )?,
                decoder: session::load(
                    &directory.join("sam_vit_h_4b8939.decoder.onnx"),
                    threads,
                    &[
                        "image_embeddings",
                        "point_coords",
                        "point_labels",
                        "mask_input",
                        "has_mask_input",
                        "orig_im_size",
                    ],
                    &["low_res_masks", "iou_predictions"],
                )?,
                encoding: None,
            })
        }
    }

    pub(super) fn execute(
        &mut self,
        shape: [u32; 4],
        image: &[u8],
        identity: String,
        points: &[ImageSelectionPoint],
        rect: Option<&ImageSelectionRect>,
        cancellation: &Cancellation,
    ) -> Result<Vec<u8>, String> {
        let (height, width) = source_size(shape)?;
        let (coords, labels) = prompts::build(points, rect, height, width)?;
        cancellation.check()?;
        self.encode(shape, image, identity, cancellation)?;
        let decoded = self.decode(coords, labels, (height, width), cancellation)?;
        Ok(decoded.coverage().collect())
    }

    /// Encodes the source unless the cached embeddings already belong to it. The encoder is the
    /// expensive half of either family, so every prompt over one source reuses this pass.
    pub(super) fn encode(
        &mut self,
        shape: [u32; 4],
        image: &[u8],
        identity: String,
        cancellation: &Cancellation,
    ) -> Result<(), String> {
        if self
            .encoding
            .as_ref()
            .is_some_and(|(cached, dimensions, _)| cached == &identity && dimensions == &shape)
        {
            return Ok(());
        }
        let options = cancellation.run_options()?;
        let embeddings = match self.family {
            Family::Sam1 => sam::encode_sam1(&mut self.encoder, shape, image, &options),
            Family::Sam2 => sam::encode_sam2(&mut self.encoder, shape, image, &options),
        }?;
        cancellation.check()?;
        self.encoding = Some((identity, shape, embeddings));
        Ok(())
    }

    /// Decodes one prompt into a mask at the requested resolution. Prompt coordinates are in
    /// source pixels; each family owns its own transform into model space. The target resolution
    /// is independent of the encoded source, so discovery can decode cheap small masks before
    /// refining the survivors.
    pub(super) fn decode(
        &mut self,
        coords: Vec<f32>,
        labels: Vec<f32>,
        (height, width): (u32, u32),
        cancellation: &Cancellation,
    ) -> Result<DecodedPrompt, String> {
        let (_, shape, embeddings) = self
            .encoding
            .as_ref()
            .ok_or("invalid_output: selection encoding unavailable")?;
        let [_, _, source_height, source_width] = *shape;
        let source = (source_height, source_width);
        let target = (height, width);
        let options = cancellation.run_options()?;
        let decoded = match self.family {
            Family::Sam1 => sam::decode_sam1(
                &mut self.decoder,
                embeddings,
                coords,
                labels,
                source,
                target,
                &options,
            ),
            Family::Sam2 => sam::decode_sam2(
                &mut self.decoder,
                embeddings,
                coords,
                labels,
                source,
                target,
                &options,
            ),
        }?;
        cancellation.check()?;
        Ok(decoded)
    }
}

pub(super) fn source_size(shape: [u32; 4]) -> Result<(u32, u32), String> {
    let [batch, channels, height, width] = shape;
    if batch != 1 || channels != 3 || u64::from(height) * u64::from(width) > 16_777_216 {
        return Err("invalid_input: selection source exceeds its budget".into());
    }
    Ok((height, width))
}

#[cfg(test)]
#[path = "../tests/selection.rs"]
mod tests;
