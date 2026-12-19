//! A subject's coverage from a background-removal model, and the background removal built on it.
//! Layer splitting reads the same coverage as its subject's soft edge, so both run one path.

use std::sync::Arc;

use image::RgbaImage;
use tauri::{AppHandle, Runtime};
use tokio_util::sync::CancellationToken;

use super::segment_image;
use crate::{
    ai::contracts::image_wire::ImageSegmentationExecutionIdentity,
    images::{
        cut_out,
        segmentation::{decode_png, encode_png, field},
        BackgroundRemovalOutput,
    },
    local_resources::{model_preparation::PreparedModels, models::catalog::SegmentationModel},
};

/// How much of every source pixel belongs to the subject, in `[0, 1]`, row-major at the source's
/// resolution.
pub(crate) async fn subject_coverage<R: Runtime>(
    app: &AppHandle<R>,
    source: Arc<RgbaImage>,
    identity: &ImageSegmentationExecutionIdentity,
    resources: &PreparedModels,
    cancellation: &CancellationToken,
) -> Result<Vec<f32>, String> {
    let spec = SegmentationModel::from_spec_id(identity.model_spec_id)?.spec();
    let dimensions = source.dimensions();
    let input = crate::foundation::blocking::run(move || {
        Ok::<_, String>(field::model_input(spec, &source))
    })
    .await?;
    let output = segment_image(app, input, identity, resources, cancellation).await?;
    if cancellation.is_cancelled() {
        return Err("cancelled".into());
    }
    crate::foundation::blocking::run(move || field::coverage(spec, &output, dimensions)).await
}

/// The subject of a rendered PNG cut out of its backdrop, as a PNG of the same size.
pub(crate) async fn remove_background<R: Runtime>(
    app: &AppHandle<R>,
    source: Vec<u8>,
    identity: &ImageSegmentationExecutionIdentity,
    resources: &PreparedModels,
    cancellation: &CancellationToken,
) -> Result<BackgroundRemovalOutput, String> {
    let image = Arc::new(crate::foundation::blocking::run(move || decode_png(&source)).await?);
    let coverage =
        subject_coverage(app, Arc::clone(&image), identity, resources, cancellation).await?;
    crate::foundation::blocking::run(move || encode_png(&cut_out(&image, &coverage))).await
}
