use std::{
    fs::{self, File},
    io::Read,
    path::Path,
};

use image::{
    imageops::{self, FilterType},
    DynamicImage, ImageFormat,
};
use tauri::AppHandle;

use super::{
    assets::{authorize_staged_or_space_asset, staging_directory},
    contracts::{PublishAssetKind, StagedPublishAsset},
};

const FASTSTART_SCAN_BYTES: usize = 65_536;

/// Checks top-level MP4/MOV atoms in the first 64 KB to verify `moov` precedes `mdat`.
/// Domestic platforms (Xiaohongshu, Douyin) reject or stall on non-faststart MP4 uploads.
pub(crate) fn check_mp4_faststart(path: &Path) -> Option<bool> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)?;
    if !matches!(ext.as_str(), "mp4" | "mov" | "m4v") {
        return None;
    }
    let mut file = File::open(path).ok()?;
    let mut buf = vec![0u8; FASTSTART_SCAN_BYTES];
    let read = file.read(&mut buf).ok()?;
    buf.truncate(read);
    let mut offset = 0usize;
    while offset + 8 <= buf.len() {
        let size = u32::from_be_bytes([
            buf[offset],
            buf[offset + 1],
            buf[offset + 2],
            buf[offset + 3],
        ]) as usize;
        let box_type = &buf[offset + 4..offset + 8];
        if box_type == b"moov" {
            return Some(true);
        }
        if box_type == b"mdat" {
            return Some(false);
        }
        if size < 8 {
            break;
        }
        offset = offset.saturating_add(size);
    }
    None
}

fn center_crop_to_aspect(src: &DynamicImage, target_w: u32, target_h: u32) -> DynamicImage {
    let (w, h) = (src.width(), src.height());
    let target_ratio = f64::from(target_w) / f64::from(target_h);
    let src_ratio = f64::from(w) / f64::from(h);
    let cropped = if src_ratio > target_ratio {
        let crop_w = ((f64::from(h) * target_ratio).round() as u32).clamp(1, w);
        let x = (w - crop_w) / 2;
        src.crop_imm(x, 0, crop_w, h)
    } else {
        let crop_h = ((f64::from(w) / target_ratio).round() as u32).clamp(1, h);
        let y = (h - crop_h) / 2;
        src.crop_imm(0, y, w, crop_h)
    };
    cropped.resize_exact(target_w, target_h, FilterType::Lanczos3)
}

fn pillarbox_16x9(src: &DynamicImage) -> DynamicImage {
    let (target_w, target_h) = (1920u32, 1080u32);
    let src_ratio = f64::from(src.width()) / f64::from(src.height());
    if src_ratio >= 1.65 {
        return center_crop_to_aspect(src, target_w, target_h);
    }
    let bg = center_crop_to_aspect(src, target_w, target_h)
        .blur(24.0)
        .brighten(-18);
    let mut canvas = bg.to_rgba8();
    let fg_w = ((f64::from(target_h) * src_ratio).round() as u32).clamp(1, target_w);
    let fg = src
        .resize_exact(fg_w, target_h, FilterType::Lanczos3)
        .to_rgba8();
    let x_offset = i64::from((target_w - fg_w) / 2);
    imageops::overlay(&mut canvas, &fg, x_offset, 0);
    DynamicImage::ImageRgba8(canvas)
}

pub(crate) fn render_cover_variant(
    app: &AppHandle,
    source_asset_path: &str,
    aspect: &str,
) -> Result<StagedPublishAsset, String> {
    let canonical = authorize_staged_or_space_asset(app, Path::new(source_asset_path.trim()))?;
    let src = image::open(&canonical).map_err(|e| format!("Failed to decode cover image: {e}"))?;
    let (rendered, ext, mime, format) = match aspect.trim() {
        "2.35:1" => (
            center_crop_to_aspect(&src, 900, 383),
            "jpg",
            "image/jpeg",
            ImageFormat::Jpeg,
        ),
        "16:9" => (pillarbox_16x9(&src), "jpg", "image/jpeg", ImageFormat::Jpeg),
        "4:3" => (
            center_crop_to_aspect(&src, 1200, 900),
            "png",
            "image/png",
            ImageFormat::Png,
        ),
        "3:4" => (
            center_crop_to_aspect(&src, 1080, 1440),
            "png",
            "image/png",
            ImageFormat::Png,
        ),
        other => {
            return Err(format!(
                "Unsupported cover aspect '{other}'; expected 2.35:1, 16:9, 4:3, or 3:4"
            ))
        }
    };

    let width = rendered.width();
    let height = rendered.height();
    let asset_id = format!("cover-{}", uuid::Uuid::new_v4().simple());
    let slug = aspect.replace([':', '.'], "x");
    let file_name = format!("cover-{slug}.{ext}");
    let out_path = staging_directory(app)?.join(format!("{asset_id}-{file_name}"));
    if format == ImageFormat::Jpeg {
        rendered
            .to_rgb8()
            .save_with_format(&out_path, format)
            .map_err(|e| e.to_string())?;
    } else {
        rendered
            .save_with_format(&out_path, format)
            .map_err(|e| e.to_string())?;
    }
    let meta = fs::metadata(&out_path).map_err(|e| e.to_string())?;
    Ok(StagedPublishAsset {
        asset_id,
        file_name,
        mime_type: mime.to_owned(),
        width: Some(width),
        height: Some(height),
        duration_seconds: None,
        thumbnail_path: None,
        faststart_ok: None,
        byte_size: meta.len(),
        asset_path: out_path.to_string_lossy().into_owned(),
        kind: PublishAssetKind::Cover,
    })
}
