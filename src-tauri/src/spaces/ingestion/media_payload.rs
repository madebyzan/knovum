use std::{fs, path::Path};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::AppHandle;
use uuid::Uuid;

use super::contracts::{sanitize_tags, PreparedCapture, MAX_CODE_PREVIEW_BYTES};
use crate::{
    foundation::{app_error::AppError, local_http::StreamedBodyFile},
    spaces::assets::{asset_directory, import::geometry::image_geometry},
};
use knovum_media::file_inspection::{classify_file, inspect_file, ResourceClassification};

/// Streaming binary upload safety ceiling (4 GiB) — keeps memory O(1) while accommodating large
/// PDFs, high-resolution images, audio recordings, and HD/4K videos on a local desktop machine.
pub(crate) const MAX_STREAMED_CAPTURE_BYTES: u64 = 4 * 1024 * 1024 * 1024;

pub(crate) async fn prepare_image_from_url(
    app: &AppHandle,
    title_override: Option<&str>,
    image_url: String,
    file_name: Option<String>,
) -> Result<PreparedCapture, AppError> {
    let trimmed = image_url.trim();
    if trimmed.is_empty() {
        return Err(AppError::invalid(
            "Image capture requires a non-empty imageUrl",
        ));
    }
    let (_, media_type, bytes) = crate::web_capture::capture_derived_image(trimmed).await?;
    let ext = match media_type.subtype().as_str() {
        "jpeg" | "jpg" => "jpg",
        "webp" => "webp",
        "gif" => "gif",
        "bmp" => "bmp",
        "tiff" => "tiff",
        "svg+xml" => "svg",
        _ => "png",
    };
    let display_name = sanitize_file_name(file_name.as_deref(), &format!("capture.{ext}"));
    let title = pick_title(title_override, Some(&display_name), "Captured Image");
    let (asset_path, source_revision, size) =
        persist_asset_bytes(app.clone(), bytes, ext.to_owned()).await?;
    let path_for_dims = asset_path.clone();
    let ext_owned = ext.to_owned();
    let dims = crate::foundation::blocking::run(move || {
        let target = Path::new(&path_for_dims);
        let result = optional_image_dimensions(target, &ext_owned);
        if result.is_err() {
            let _ = fs::remove_file(target);
        }
        result
    })
    .await?;
    Ok(build_image_capture(
        title,
        asset_path,
        display_name,
        size,
        dims,
        source_revision,
    ))
}

pub(crate) async fn finalize_streamed_capture(
    streamed: StreamedBodyFile,
    title_override: Option<&str>,
    tags: &[String],
    content_type: &str,
    file_name: Option<String>,
) -> Result<PreparedCapture, AppError> {
    let clean_tags = sanitize_tags(tags)?;
    let title_owned = title_override.map(str::to_owned);
    let content_type_owned = content_type.to_owned();
    let mut prepared = crate::foundation::blocking::run(move || {
        finalize_streamed_capture_sync(
            streamed,
            title_owned.as_deref(),
            &content_type_owned,
            file_name,
        )
    })
    .await?;
    if !clean_tags.is_empty() {
        prepared.data["tags"] = json!(clean_tags);
    }
    Ok(prepared)
}

fn finalize_streamed_capture_sync(
    streamed: StreamedBodyFile,
    title_override: Option<&str>,
    content_type: &str,
    file_name: Option<String>,
) -> Result<PreparedCapture, String> {
    let mime = content_type
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let ext = infer_file_extension(&streamed.head_bytes, &mime, file_name.as_deref());
    let size = streamed.size_bytes;
    let source_revision = format!("sha256:{}", streamed.sha256);
    let target = streamed
        .path()
        .with_file_name(format!("capture-{}.{ext}", Uuid::new_v4()));
    streamed
        .persist_to(&target)
        .map_err(|error| error.to_string())?;
    let result = build_capture_payload(
        &target,
        size,
        source_revision,
        title_override,
        file_name.as_deref(),
        &ext,
        &mime,
    );
    if result.is_err() {
        let _ = fs::remove_file(&target);
    }
    result
}

fn build_capture_payload(
    target: &Path,
    size_u64: u64,
    source_revision: String,
    title_override: Option<&str>,
    file_name: Option<&str>,
    ext: &str,
    mime: &str,
) -> Result<PreparedCapture, String> {
    let size = i64::try_from(size_u64).map_err(|_| "Uploaded file size overflow".to_owned())?;
    let display_name = sanitize_file_name(file_name, &format!("capture.{ext}"));
    let asset_path = target.to_string_lossy().into_owned();
    let name_class = classify_file(Path::new(&display_name));
    let classification = match name_class {
        ResourceClassification::File => classify_file(target),
        other => other,
    };

    if classification == ResourceClassification::Image || mime.starts_with("image/") {
        let dims = optional_image_dimensions(target, ext)?;
        let title = pick_title(title_override, Some(&display_name), "Captured Image");
        return Ok(build_image_capture(
            title,
            asset_path,
            display_name,
            size,
            dims,
            source_revision,
        ));
    }
    if classification == ResourceClassification::Video || mime.starts_with("video/") {
        let title = pick_title(title_override, Some(&display_name), "Captured Video");
        return Ok(build_asset_capture(
            "video",
            title,
            asset_path,
            display_name,
            size,
            source_revision,
            (360.0, 220.0),
        ));
    }
    if classification == ResourceClassification::Audio || mime.starts_with("audio/") {
        let title = pick_title(title_override, Some(&display_name), "Captured Audio");
        return Ok(build_asset_capture(
            "audio",
            title,
            asset_path,
            display_name,
            size,
            source_revision,
            (320.0, 140.0),
        ));
    }
    if let ResourceClassification::SourceCode(detected_lang) = classification {
        let inspect_name = if name_class == ResourceClassification::File {
            format!("{display_name}.{ext}")
        } else {
            display_name.clone()
        };
        let inspected = inspect_file(target, &inspect_name)?;
        let language = inspected
            .preview_language
            .unwrap_or_else(|| detected_lang.to_owned());
        let title = pick_title(title_override, Some(&display_name), "Captured Code");
        let mut data = json!({
            "kind": "code",
            "title": title,
            "assetPath": asset_path.clone(),
            "fileName": display_name,
            "previewLanguage": language,
            "sizeBytes": size,
            "sourceRevision": source_revision,
        });
        if let Some(preview) = inspected.preview_text {
            data["previewText"] = Value::String(truncate_utf8(&preview, MAX_CODE_PREVIEW_BYTES));
        }
        return Ok(PreparedCapture {
            kind: "code",
            title,
            width: 340.0,
            height: 240.0,
            data,
            created_asset_path: Some(asset_path),
        });
    }
    let title = pick_title(title_override, Some(&display_name), "Captured File");
    Ok(build_asset_capture(
        "file",
        title,
        asset_path,
        display_name,
        size,
        source_revision,
        (320.0, 160.0),
    ))
}

fn build_image_capture(
    title: String,
    asset_path: String,
    display_name: String,
    size_bytes: i64,
    dims: Option<(i64, i64)>,
    source_revision: String,
) -> PreparedCapture {
    let mut capture = build_asset_capture(
        "image",
        title,
        asset_path,
        display_name,
        size_bytes,
        source_revision,
        (320.0, 240.0),
    );
    if let Some((width, height)) = dims {
        capture.data["intrinsicWidth"] = json!(width);
        capture.data["intrinsicHeight"] = json!(height);
    }
    capture
}

fn build_asset_capture(
    kind: &'static str,
    title: String,
    asset_path: String,
    display_name: String,
    size_bytes: i64,
    source_revision: String,
    (width, height): (f64, f64),
) -> PreparedCapture {
    PreparedCapture {
        kind,
        title: title.clone(),
        width,
        height,
        data: json!({
            "kind": kind,
            "title": title,
            "assetPath": asset_path.clone(),
            "fileName": display_name,
            "sizeBytes": size_bytes,
            "sourceRevision": source_revision,
        }),
        created_asset_path: Some(asset_path),
    }
}

/// Reads EXIF-adjusted dimensions from the header without decoding pixels into RAM.
/// Rejects corrupt files for natively decoded raster formats, and omits dimensions gracefully
/// for valid formats not enabled in the `image` crate (e.g. SVG, GIF, AVIF, HEIC, ICO).
fn optional_image_dimensions(path: &Path, ext: &str) -> Result<Option<(i64, i64)>, String> {
    let natively_decoded = matches!(
        ext,
        "png" | "jpg" | "jpeg" | "webp" | "bmp" | "tiff" | "tif"
    );
    match image_geometry(path) {
        Ok((width, height)) if width > 0 && height > 0 => {
            Ok(Some((i64::from(width), i64::from(height))))
        }
        Ok(_) if natively_decoded => Err("Image payload has invalid dimensions".to_owned()),
        Err(_) if natively_decoded => Err("Image payload could not be decoded".to_owned()),
        _ => Ok(None),
    }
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

pub(super) fn truncate_utf8(input: &str, max_bytes: usize) -> String {
    if input.len() <= max_bytes {
        return input.to_owned();
    }
    let mut end = max_bytes;
    while end > 0 && !input.is_char_boundary(end) {
        end -= 1;
    }
    input[..end].to_owned()
}

/// Resolves the storage extension with binary magic-byte sniffing taking priority over untrusted
/// client filenames (preventing extension spoofing like `image.php` for PNG payloads).
fn infer_file_extension(head_bytes: &[u8], mime: &str, file_name: Option<&str>) -> String {
    if let Some(kind) = infer::get(head_bytes) {
        return kind.extension().to_owned();
    }
    if let Some(ext) = file_name
        .and_then(|name| name.rsplit_once('.').map(|(_, ext)| ext))
        .map(|ext| ext.trim().to_ascii_lowercase())
        .filter(|ext| {
            !ext.is_empty() && ext.len() <= 16 && ext.chars().all(|c| c.is_ascii_alphanumeric())
        })
    {
        return ext;
    }
    if !mime.is_empty() {
        if let Some(exts) = mime_guess::get_mime_extensions_str(mime) {
            if let Some(first) = exts.first() {
                return (*first).to_owned();
            }
        }
    }
    "bin".to_owned()
}
