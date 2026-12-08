use std::fs;

use base64::Engine;
use serde_json::json;
use sha2::{Digest, Sha256};
use tauri::AppHandle;
use uuid::Uuid;

use super::payload::PreparedCapture;
use crate::{foundation::app_error::AppError, spaces::assets::asset_directory};

const MAX_CAPTURED_IMAGE_BYTES: usize = 8 * 1024 * 1024;

pub(super) async fn prepare_image(
    app: &AppHandle,
    title_override: Option<&str>,
    image_url: Option<String>,
    base64_data: Option<String>,
    file_name: Option<String>,
) -> Result<PreparedCapture, AppError> {
    let (bytes, ext) = decode_image_source(image_url, base64_data).await?;
    let display_name = sanitize_file_name(file_name.as_deref(), &format!("capture.{ext}"));
    let title = pick_title(title_override, Some(&display_name), "Captured Image");
    let app_handle = app.clone();
    let ext_owned = ext.to_owned();
    let (asset_path, source_revision, size, dims) = crate::foundation::blocking::run(move || {
        let dims = image::load_from_memory(&bytes)
            .map(|img| (img.width() as i64, img.height() as i64))
            .map_err(|_| "Image payload could not be decoded".to_owned())?;
        let dir = asset_directory(&app_handle)?;
        let target = dir.join(format!("capture-{}.{ext_owned}", Uuid::new_v4()));
        let digest = format!("sha256:{}", hex::encode(Sha256::digest(&bytes)));
        let size = bytes.len() as i64;
        fs::write(&target, &bytes).map_err(|error| error.to_string())?;
        Ok::<_, String>((target.to_string_lossy().into_owned(), digest, size, dims))
    })
    .await?;
    Ok(PreparedCapture {
        kind: "image",
        title: title.clone(),
        width: 320.0,
        height: 240.0,
        data: json!({
            "kind": "image",
            "title": title,
            "assetPath": asset_path.clone(),
            "fileName": display_name,
            "size": size,
            "intrinsicWidth": dims.0,
            "intrinsicHeight": dims.1,
            "sourceRevision": source_revision,
        }),
        created_asset_path: Some(asset_path),
    })
}

pub(super) async fn persist_asset_bytes(
    app: AppHandle,
    bytes: Vec<u8>,
    ext: String,
) -> Result<(String, String, i64), AppError> {
    Ok(crate::foundation::blocking::run(move || {
        let dir = asset_directory(&app)?;
        let target = dir.join(format!("capture-{}.{ext}", Uuid::new_v4()));
        let digest = format!("sha256:{}", hex::encode(Sha256::digest(&bytes)));
        let size = bytes.len() as i64;
        fs::write(&target, &bytes).map_err(|error| error.to_string())?;
        Ok::<_, String>((target.to_string_lossy().into_owned(), digest, size))
    })
    .await?)
}

pub(super) fn sanitize_file_name(raw: Option<&str>, fallback: &str) -> String {
    let candidate = raw
        .map(str::trim)
        .filter(|v| !v.is_empty() && !v.contains('/') && !v.contains('\\'))
        .unwrap_or(fallback);
    candidate.chars().take(255).collect()
}

pub(super) fn pick_title(primary: Option<&str>, secondary: Option<&str>, fallback: &str) -> String {
    primary
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .or_else(|| secondary.map(str::trim).filter(|v| !v.is_empty()))
        .unwrap_or(fallback)
        .chars()
        .take(180)
        .collect()
}

async fn decode_image_source(
    image_url: Option<String>,
    base64_data: Option<String>,
) -> Result<(Vec<u8>, &'static str), AppError> {
    match (image_url, base64_data) {
        (Some(url), None) => {
            let (_, media_type, bytes) =
                crate::web_capture::capture_derived_image(url.trim()).await?;
            let ext = match media_type.subtype().as_str() {
                "jpeg" | "jpg" => "jpg",
                "webp" => "webp",
                "gif" => "gif",
                "avif" => "avif",
                _ => "png",
            };
            Ok((bytes, ext))
        }
        (None, Some(encoded)) => {
            let raw = encoded
                .trim()
                .split_once(";base64,")
                .map(|(_, rest)| rest)
                .unwrap_or(encoded.trim());
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(raw)
                .map_err(|_| "Image base64Data is invalid")?;
            if bytes.is_empty() || bytes.len() > MAX_CAPTURED_IMAGE_BYTES {
                return Err("Captured image must be between 1 byte and 8 MiB".into());
            }
            let format = image::guess_format(&bytes).map_err(|_| "Unsupported image format")?;
            let ext = match format {
                image::ImageFormat::Jpeg => "jpg",
                image::ImageFormat::WebP => "webp",
                image::ImageFormat::Gif => "gif",
                image::ImageFormat::Avif => "avif",
                _ => "png",
            };
            Ok((bytes, ext))
        }
        _ => Err("Image capture requires exactly one of imageUrl or base64Data".into()),
    }
}
