use std::{
    fs,
    path::{Path, PathBuf},
};

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use tauri::{AppHandle, Manager};

use super::{
    contracts::{
        PublishAssetKind, StagedPublishAsset, MAX_PUBLISH_ASSET_BYTES, MAX_PUBLISH_VIDEO_BYTES,
    },
    markdown_assets::rewrite_bundle_asset_references,
    media_prep::check_mp4_faststart,
    requests::{ExportPublishBundleRequest, StagePublishAssetRequest},
    source_extract::infer_media_mime,
};
use crate::spaces::assets::access;

const PUBLISH_STAGING_DIR: &str = "publish-staging";
const MAX_SCREENSHOT_BYTES: usize = 6 * 1024 * 1024;

fn sanitize_filename(raw: &str) -> String {
    let filtered: String = raw
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_') {
                ch
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = filtered.trim_matches('.');
    if trimmed.is_empty() {
        "asset.png".to_owned()
    } else {
        trimmed.to_owned()
    }
}

pub(crate) fn staging_directory(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|error| error.to_string())?
        .join(PUBLISH_STAGING_DIR);
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir)
}

pub(crate) fn save_verification_screenshot(
    app: &AppHandle,
    record_id: &str,
    base64_jpeg: &str,
) -> Result<String, String> {
    let decoded = BASE64
        .decode(base64_jpeg.trim())
        .map_err(|error| format!("Invalid screenshot base64: {error}"))?;
    if decoded.is_empty() || decoded.len() > MAX_SCREENSHOT_BYTES {
        return Err("Verification screenshot exceeds allowed size".into());
    }
    let dir = staging_directory(app)?.join("shots");
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let safe_id = sanitize_filename(record_id);
    let path = dir.join(format!("{safe_id}.jpg"));
    fs::write(&path, &decoded).map_err(|error| error.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

pub(crate) fn authorize_staged_or_space_asset(
    app: &AppHandle,
    candidate: &Path,
) -> Result<PathBuf, String> {
    if let Ok(path) = access::authorize_spaces_asset(app, candidate) {
        return Ok(path);
    }
    let staging =
        dunce::canonicalize(staging_directory(app)?).map_err(|error| error.to_string())?;
    let canonical = dunce::canonicalize(candidate).map_err(|error| error.to_string())?;
    if canonical.starts_with(&staging) && canonical.is_file() {
        return Ok(canonical);
    }
    Err("Only Space-owned or staged publish assets can be accessed".into())
}

pub(crate) fn stage_rendered_asset(
    app: &AppHandle,
    request: StagePublishAssetRequest,
) -> Result<StagedPublishAsset, String> {
    let mime = request.mime_type.trim().to_ascii_lowercase();
    if !matches!(mime.as_str(), "image/png" | "image/jpeg" | "image/webp") {
        return Err("Publish assets must be PNG, JPEG, or WebP images".into());
    }
    let decoded = BASE64
        .decode(request.base64_data.trim())
        .map_err(|error| format!("Invalid base64 image payload: {error}"))?;
    if decoded.is_empty() {
        return Err("Publish asset payload cannot be empty".into());
    }
    if decoded.len() > MAX_PUBLISH_ASSET_BYTES {
        return Err("Publish asset exceeds the 20 MB limit".into());
    }

    let asset_id = format!("staged-{}", uuid::Uuid::new_v4().simple());
    let file_name = sanitize_filename(&request.file_name);
    let target_path = staging_directory(app)?.join(format!("{asset_id}-{file_name}"));
    fs::write(&target_path, &decoded).map_err(|error| error.to_string())?;

    Ok(StagedPublishAsset {
        asset_id,
        file_name,
        mime_type: mime,
        width: request.width,
        height: request.height,
        duration_seconds: None,
        thumbnail_path: None,
        faststart_ok: None,
        byte_size: decoded.len() as u64,
        asset_path: target_path.to_string_lossy().into_owned(),
        kind: request.kind,
    })
}

pub(crate) fn stage_local_media_file(
    app: &AppHandle,
    file_path: &str,
) -> Result<StagedPublishAsset, String> {
    let source = PathBuf::from(file_path.trim());
    if !source.is_file() {
        return Err("Selected media file does not exist".into());
    }
    let mime = infer_media_mime(&source, "");
    let kind = if mime.starts_with("video/") {
        PublishAssetKind::Video
    } else if mime.starts_with("image/") {
        PublishAssetKind::Image
    } else {
        return Err(
            "Only image (PNG/JPG/WebP/GIF) or video (MP4/MOV/WebM) files are supported".into(),
        );
    };
    let meta = fs::metadata(&source).map_err(|error| error.to_string())?;
    let max_bytes = if kind == PublishAssetKind::Video {
        MAX_PUBLISH_VIDEO_BYTES
    } else {
        MAX_PUBLISH_ASSET_BYTES
    };
    if meta.len() as usize > max_bytes {
        return Err("Selected media file exceeds the platform size limit".into());
    }
    let raw_name = source
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("media");
    let safe_name = sanitize_filename(raw_name);
    let asset_id = format!("local-{}", uuid::Uuid::new_v4().simple());
    let target_path = staging_directory(app)?.join(format!("{asset_id}-{safe_name}"));
    fs::copy(&source, &target_path).map_err(|error| error.to_string())?;
    let faststart_ok = if kind == PublishAssetKind::Video {
        check_mp4_faststart(&target_path)
    } else {
        None
    };

    Ok(StagedPublishAsset {
        asset_id,
        file_name: raw_name.to_owned(),
        mime_type: mime,
        width: None,
        height: None,
        duration_seconds: None,
        thumbnail_path: None,
        faststart_ok,
        byte_size: meta.len(),
        asset_path: target_path.to_string_lossy().into_owned(),
        kind,
    })
}

pub(crate) fn validate_approved_assets(
    app: &AppHandle,
    assets: &[StagedPublishAsset],
) -> Result<Vec<StagedPublishAsset>, String> {
    let mut verified = Vec::with_capacity(assets.len());
    for asset in assets {
        let canonical = authorize_staged_or_space_asset(app, Path::new(&asset.asset_path))?;
        let meta = fs::metadata(&canonical).map_err(|error| error.to_string())?;
        let max_bytes = if asset.kind == PublishAssetKind::Video {
            MAX_PUBLISH_VIDEO_BYTES
        } else {
            MAX_PUBLISH_ASSET_BYTES
        };
        if meta.len() as usize > max_bytes {
            return Err(format!("Asset {} exceeds the size limit", asset.file_name));
        }
        let mut copy = asset.clone();
        copy.asset_path = canonical.to_string_lossy().into_owned();
        copy.byte_size = meta.len();
        if copy.kind == PublishAssetKind::Video && copy.faststart_ok.is_none() {
            copy.faststart_ok = check_mp4_faststart(&canonical);
        }
        verified.push(copy);
    }
    Ok(verified)
}

pub(crate) fn export_bundle(
    app: &AppHandle,
    request: ExportPublishBundleRequest,
) -> Result<String, String> {
    let destination = PathBuf::from(request.destination_dir.trim());
    access::authorize_destination(app, &destination)?;
    let slug = format!(
        "knovum-publish-{}-{}",
        request.platform_id.as_str(),
        crate::foundation::clock::unix_time_millis().unwrap_or(0)
    );
    let bundle_dir = destination.join(slug);
    fs::create_dir_all(&bundle_dir).map_err(|error| error.to_string())?;

    let verified = validate_approved_assets(app, &request.approved_assets)?;
    let mut exported_pairs = Vec::with_capacity(verified.len());
    if !verified.is_empty() {
        let assets_dir = bundle_dir.join("assets");
        fs::create_dir_all(&assets_dir).map_err(|error| error.to_string())?;
        for (idx, asset) in verified.into_iter().enumerate() {
            let safe_name = format!("{:02}-{}", idx + 1, sanitize_filename(&asset.file_name));
            fs::copy(&asset.asset_path, assets_dir.join(&safe_name))
                .map_err(|error| error.to_string())?;
            exported_pairs.push((asset, format!("./assets/{safe_name}")));
        }
    }

    let markdown_raw = if request.payload.title.trim().is_empty() {
        request.payload.body_markdown.clone()
    } else {
        format!(
            "# {}\n\n{}",
            request.payload.title.trim(),
            request.payload.body_markdown
        )
    };
    let markdown_doc = rewrite_bundle_asset_references(&markdown_raw, &exported_pairs);
    fs::write(bundle_dir.join("post.md"), markdown_doc).map_err(|error| error.to_string())?;
    if !request.payload.body_html.trim().is_empty() {
        let html_body =
            rewrite_bundle_asset_references(&request.payload.body_html, &exported_pairs);
        let html_doc = format!(
            "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"/><title>{}</title></head><body>{}</body></html>",
            request.payload.title, html_body
        );
        fs::write(bundle_dir.join("post.html"), html_doc).map_err(|error| error.to_string())?;
    }
    let manifest = serde_json::to_string_pretty(&request.payload).map_err(|e| e.to_string())?;
    fs::write(bundle_dir.join("manifest.json"), manifest).map_err(|error| error.to_string())?;
    Ok(bundle_dir.to_string_lossy().into_owned())
}
