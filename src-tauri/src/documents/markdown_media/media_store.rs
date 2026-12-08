use std::{
    fs,
    path::{Path, PathBuf},
};

use image::{GenericImageView, ImageFormat};
use percent_encoding::{utf8_percent_encode, AsciiSet, NON_ALPHANUMERIC};
use tauri::Manager;
use uuid::Uuid;

const MAX_EDITOR_IMAGE_BYTES: usize = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS: u64 = 25_000_000;

// Matches JavaScript `encodeURIComponent` used by Tauri's `convertFileSrc`.
const URI_COMPONENT_ENCODE: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'!')
    .remove(b'~')
    .remove(b'*')
    .remove(b'\'')
    .remove(b'(')
    .remove(b')');

pub(crate) fn editor_asset_directory<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> Result<PathBuf, String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("spaces")
        .join("assets");
    fs::create_dir_all(&path).map_err(|error| error.to_string())?;
    Ok(path)
}

pub(crate) fn to_webview_url(path: &Path) -> Result<String, String> {
    let raw = path
        .to_str()
        .ok_or("Managed asset path is not valid UTF-8")?;
    let encoded = utf8_percent_encode(raw, URI_COMPONENT_ENCODE).to_string();
    #[cfg(target_os = "windows")]
    {
        Ok(format!("http://asset.localhost/{encoded}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(format!("asset://localhost/{encoded}"))
    }
}

pub(crate) fn import_trusted_image_file(
    app: &tauri::AppHandle,
    source: &Path,
) -> Result<String, String> {
    if !source.is_file() {
        return Err("Editor images must be regular files".into());
    }
    let size = fs::metadata(source)
        .map_err(|error| error.to_string())?
        .len();
    let size = usize::try_from(size).map_err(|_| "Editor image size exceeds this platform")?;
    validate_image_size(size)?;
    let bytes = fs::read(source).map_err(|error| error.to_string())?;
    persist_detected_image_bytes(app, bytes)
}

pub(crate) fn persist_detected_image_bytes(
    app: &tauri::AppHandle,
    bytes: Vec<u8>,
) -> Result<String, String> {
    validate_image_size(bytes.len())?;
    let media_type = detect_image_media_type(&bytes)?;
    let format = format_for_media_type(media_type)?;
    persist_image_bytes(app, bytes, format)
}

pub(crate) fn persist_declared_image_bytes(
    app: &tauri::AppHandle,
    bytes: Vec<u8>,
    declared_media_type: &str,
) -> Result<String, String> {
    validate_image_size(bytes.len())?;
    let format = format_for_media_type(declared_media_type)?;
    let detected_media_type = detect_image_media_type(&bytes)?;
    if detected_media_type != declared_media_type {
        return Err("Editor image bytes do not match the declared type".to_owned());
    }
    persist_image_bytes(app, bytes, format)
}

fn persist_image_bytes(
    app: &tauri::AppHandle,
    bytes: Vec<u8>,
    format: ImageFormat,
) -> Result<String, String> {
    validate_image_dimensions(&bytes, format)?;
    let extension = extension_for_format(format);
    let target =
        editor_asset_directory(app)?.join(format!("editor-{}.{extension}", Uuid::new_v4()));
    fs::write(&target, bytes).map_err(|error| error.to_string())?;
    Ok(target.to_string_lossy().into_owned())
}

pub(crate) fn validate_image_size(size: usize) -> Result<(), String> {
    if size == 0 || size > MAX_EDITOR_IMAGE_BYTES {
        Err("Editor images must be between 1 byte and 20 MiB".to_owned())
    } else {
        Ok(())
    }
}

pub(crate) fn detect_image_media_type(bytes: &[u8]) -> Result<&'static str, String> {
    infer::get(bytes)
        .map(|kind| kind.mime_type())
        .ok_or_else(|| "Image type could not be verified".to_owned())
}

pub(crate) fn validate_image_dimensions(bytes: &[u8], format: ImageFormat) -> Result<(), String> {
    let image =
        image::load_from_memory_with_format(bytes, format).map_err(|error| error.to_string())?;
    let (width, height) = image.dimensions();
    if width == 0 || height == 0 || u64::from(width) * u64::from(height) > MAX_IMAGE_PIXELS {
        return Err("Space image dimensions are invalid or too large".to_owned());
    }
    Ok(())
}

pub(crate) fn format_for_media_type(media_type: &str) -> Result<ImageFormat, String> {
    match media_type {
        "image/png" => Ok(ImageFormat::Png),
        "image/jpeg" => Ok(ImageFormat::Jpeg),
        "image/gif" => Ok(ImageFormat::Gif),
        "image/webp" => Ok(ImageFormat::WebP),
        _ => Err("Unsupported editor image type".to_owned()),
    }
}

pub(crate) const fn extension_for_format(format: ImageFormat) -> &'static str {
    match format {
        ImageFormat::Png => "png",
        ImageFormat::Jpeg => "jpg",
        ImageFormat::Gif => "gif",
        ImageFormat::WebP => "webp",
        _ => unreachable!(),
    }
}
