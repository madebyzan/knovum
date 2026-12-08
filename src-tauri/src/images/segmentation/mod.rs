//! Pure image segmentation input/output preprocessing and PNG encoding/decoding.

pub(crate) mod field;

#[cfg(test)]
mod tests;

use std::io::Cursor;

use image::{GenericImageView, ImageFormat, ImageReader, Limits, RgbaImage};

use super::{BackgroundRemovalOutput, MAX_PNG_BYTES};

const MAX_SOURCE_BYTES: u64 = 64 * 1024 * 1024;
const MAX_IMAGE_PIXELS: u64 = 100_000_000;
const MAX_IMAGE_DIMENSION: u32 = 10_000;

pub(crate) fn decode_png(source: &[u8]) -> Result<RgbaImage, String> {
    if source.is_empty() || source.len() as u64 > MAX_SOURCE_BYTES {
        return Err("Background-removal input must be a non-empty PNG up to 64 MiB".into());
    }
    // The source is always the engine-rendered PNG of what the user sees, so orientation is
    // already applied and no other format is accepted at this boundary.
    let mut reader = ImageReader::with_format(Cursor::new(source), ImageFormat::Png);
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_IMAGE_DIMENSION);
    limits.max_image_height = Some(MAX_IMAGE_DIMENSION);
    reader.limits(limits);
    let image = reader.decode().map_err(|error| error.to_string())?;
    let (width, height) = image.dimensions();
    if width == 0 || height == 0 || u64::from(width) * u64::from(height) > MAX_IMAGE_PIXELS {
        return Err("Background-removal image dimensions are invalid".into());
    }
    Ok(image.into_rgba8())
}

pub(crate) fn encode_png(foreground: &RgbaImage) -> Result<BackgroundRemovalOutput, String> {
    let mut png = Cursor::new(Vec::new());
    foreground
        .write_to(&mut png, ImageFormat::Png)
        .map_err(|error| error.to_string())?;
    let png = png.into_inner();
    if png.len() > MAX_PNG_BYTES {
        return Err("Background-removal PNG exceeds 64 MiB".into());
    }
    Ok(BackgroundRemovalOutput {
        png,
        width: foreground.width(),
        height: foreground.height(),
    })
}
