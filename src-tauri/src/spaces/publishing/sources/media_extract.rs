use std::{fs, path::Path};

use serde_json::Value;
use tauri::AppHandle;

use super::super::contracts::{PublishAssetKind, PublishSourceAsset};
use super::extract::clean_str;
use crate::spaces::{assets::access, previews};

pub(crate) fn infer_media_mime(path: &Path, fallback: &str) -> String {
    mime_guess::from_path(path)
        .first_raw()
        .map(str::to_owned)
        .or_else(|| (!fallback.is_empty()).then(|| fallback.to_owned()))
        .unwrap_or_else(|| "application/octet-stream".to_owned())
}

fn extract_duration_seconds(data: &Value) -> Option<u64> {
    if let Some(secs) = data.get("durationSeconds").and_then(Value::as_u64) {
        return Some(secs);
    }
    data.get("mediaAnalysis")
        .and_then(|ma| ma.get("durationMs"))
        .and_then(Value::as_u64)
        .map(|ms| (ms + 500) / 1000)
}

fn extract_dimension(data: &Value, keys: &[&str]) -> Option<u32> {
    keys.iter()
        .find_map(|k| data.get(*k).and_then(Value::as_u64))
        .and_then(|v| u32::try_from(v).ok())
}

fn authorize_thumbnail(app: Option<&AppHandle>, preview_path: &str) -> Option<String> {
    if preview_path.is_empty() {
        return None;
    }
    let Some(app_handle) = app else {
        return Some(preview_path.to_owned());
    };
    let path = Path::new(preview_path);
    previews::authorize_generated_preview(app_handle, path)
        .or_else(|_| access::authorize_spaces_asset(app_handle, path))
        .ok()
        .map(|p| p.to_string_lossy().into_owned())
}

pub(super) fn extract_media_assets(
    app: Option<&AppHandle>,
    node_id: &str,
    data: &Value,
) -> Vec<PublishSourceAsset> {
    let Some(raw_path) = ["assetPath", "previewImagePath"]
        .into_iter()
        .map(|k| clean_str(data, k))
        .find(|v| !v.is_empty())
    else {
        return Vec::new();
    };
    let resolved_path = if let Some(app_handle) = app {
        let Ok(canonical) = access::authorize_spaces_asset(app_handle, Path::new(&raw_path)) else {
            return Vec::new();
        };
        canonical
    } else {
        std::path::PathBuf::from(&raw_path)
    };
    let mime = infer_media_mime(&resolved_path, &clean_str(data, "mimeType"));
    let asset_kind = if mime.starts_with("video/") {
        PublishAssetKind::Video
    } else if mime.starts_with("image/") {
        PublishAssetKind::Image
    } else {
        return Vec::new();
    };
    let byte_size = fs::metadata(&resolved_path)
        .map(|m| m.len())
        .or_else(|_| data.get("sizeBytes").and_then(Value::as_u64).ok_or(()))
        .unwrap_or(0);
    let file_name = clean_str(data, "fileName");
    let resolved_name = if file_name.is_empty() {
        resolved_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(if asset_kind == PublishAssetKind::Video {
                "video.mp4"
            } else {
                "image.png"
            })
            .to_owned()
    } else {
        file_name
    };
    let thumbnail_path = authorize_thumbnail(app, &clean_str(data, "previewPath"));

    vec![PublishSourceAsset {
        asset_id: format!("node-asset-{node_id}"),
        node_id: node_id.to_owned(),
        file_name: resolved_name,
        mime_type: mime,
        width: extract_dimension(data, &["intrinsicWidth", "naturalWidth", "width"]),
        height: extract_dimension(data, &["intrinsicHeight", "naturalHeight", "height"]),
        duration_seconds: if asset_kind == PublishAssetKind::Video {
            extract_duration_seconds(data)
        } else {
            None
        },
        thumbnail_path,
        byte_size,
        asset_path: resolved_path.to_string_lossy().into_owned(),
        kind: asset_kind,
    }]
}
