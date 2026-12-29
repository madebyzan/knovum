use std::{
    collections::{BTreeSet, HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

use knovum_documents::markdown_media::{rewrite_markdown_media, to_webview_url};
use percent_encoding::{percent_decode_str, utf8_percent_encode, AsciiSet, NON_ALPHANUMERIC};
use sqlx::{Row, SqlitePool};
use tauri::AppHandle;
use url::Url;

use super::{
    contracts::{PublishAssetKind, PublishSourceAsset, StagedPublishAsset},
    source_media_extract::infer_media_mime,
};
use crate::spaces::assets::access;

const KNOVUM_NODE_PREFIX: &str = "knovum-node://";
const ASSET_URL_PREFIXES: &[&str] = &[
    "asset://localhost/",
    "http://asset.localhost/",
    "https://asset.localhost/",
];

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

pub(super) fn decode_local_asset_url(dest_url: &str) -> Option<PathBuf> {
    let trimmed = dest_url.trim();
    if trimmed.starts_with("file://") {
        let parsed = Url::parse(trimmed).ok()?;
        return parsed.to_file_path().ok();
    }
    for prefix in ASSET_URL_PREFIXES {
        if let Some(rest) = trimmed.strip_prefix(prefix) {
            let without_query = rest.split(['?', '#']).next().unwrap_or(rest);
            let decoded = percent_decode_str(without_query).decode_utf8().ok()?;
            let raw = decoded.as_ref();
            if raw.is_empty() {
                return None;
            }
            return Some(PathBuf::from(raw));
        }
    }
    None
}

async fn resolve_knovum_node_paths(
    pool: &SqlitePool,
    space_id: &str,
    markdown: &str,
) -> HashMap<String, String> {
    let mut ids = BTreeSet::new();
    let _ = rewrite_markdown_media(markdown, |dest_url| {
        if let Some(raw_id) = dest_url.trim().strip_prefix(KNOVUM_NODE_PREFIX) {
            let id = raw_id.split(['?', '#']).next().unwrap_or(raw_id).trim();
            if !id.is_empty() {
                ids.insert(id.to_owned());
            }
        }
        Ok(None)
    });
    if ids.is_empty() {
        return HashMap::new();
    }
    let id_vec: Vec<&str> = ids.iter().map(String::as_str).collect();
    let Ok(rows) = sqlx::query(
        "SELECT id, json_extract(data, '$.assetPath') AS asset_path
         FROM spaces_nodes
         WHERE space_id = $1 AND kind IN ('image', 'video') AND deleted_at IS NULL
           AND id IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(&id_vec))
    .fetch_all(pool)
    .await
    else {
        return HashMap::new();
    };
    let mut map = HashMap::with_capacity(rows.len());
    for row in rows {
        let Ok(id) = row.try_get::<String, _>("id") else {
            continue;
        };
        if let Ok(Some(path)) = row.try_get::<Option<String>, _>("asset_path") {
            if !path.trim().is_empty() {
                map.insert(id, path);
            }
        }
    }
    map
}

fn build_source_asset(
    app: Option<&AppHandle>,
    node_id: &str,
    index: usize,
    raw_path: &Path,
) -> Option<PublishSourceAsset> {
    let resolved_path = if let Some(app_handle) = app {
        access::authorize_spaces_asset(app_handle, raw_path).ok()?
    } else if raw_path.is_file() {
        raw_path.to_path_buf()
    } else {
        return None;
    };
    let mime = infer_media_mime(&resolved_path, "");
    let kind = if mime.starts_with("video/") {
        PublishAssetKind::Video
    } else if mime.starts_with("image/") {
        PublishAssetKind::Image
    } else {
        return None;
    };
    let byte_size = fs::metadata(&resolved_path).map(|m| m.len()).unwrap_or(0);
    let file_name = resolved_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("image.png")
        .to_owned();
    Some(PublishSourceAsset {
        asset_id: format!("md-asset-{node_id}-{index}"),
        node_id: node_id.to_owned(),
        file_name,
        mime_type: mime,
        width: None,
        height: None,
        duration_seconds: None,
        thumbnail_path: None,
        byte_size,
        asset_path: resolved_path.to_string_lossy().into_owned(),
        kind,
    })
}

/// Extracts all local images and videos embedded in a Markdown node (`asset://`, `http://asset.localhost/`,
/// `file://`, or `knovum-node://`), preserving document order and normalizing `knovum-node://` to WebView URLs.
pub(super) async fn extract_inline_markdown_assets(
    pool: &SqlitePool,
    app: Option<&AppHandle>,
    space_id: &str,
    node_id: &str,
    markdown: &str,
    existing_paths: &HashSet<String>,
) -> (String, Vec<PublishSourceAsset>) {
    if markdown.trim().is_empty() || !markdown.contains("![") {
        return (markdown.to_owned(), Vec::new());
    }
    let node_paths = resolve_knovum_node_paths(pool, space_id, markdown).await;
    let mut seen_paths = existing_paths.clone();
    let mut assets = Vec::new();

    let rewritten = rewrite_markdown_media(markdown, |dest_url| {
        let trimmed = dest_url.trim();
        let (candidate, rewrite_url) =
            if let Some(raw_id) = trimmed.strip_prefix(KNOVUM_NODE_PREFIX) {
                let id = raw_id.split(['?', '#']).next().unwrap_or(raw_id).trim();
                let Some(path_str) = node_paths.get(id) else {
                    return Ok(None);
                };
                let path = PathBuf::from(path_str);
                let webview_url = to_webview_url(&path).ok();
                (Some(path), webview_url)
            } else {
                (decode_local_asset_url(trimmed), None)
            };

        if let Some(path) = candidate {
            if let Some(asset) = build_source_asset(app, node_id, assets.len() + 1, &path) {
                if seen_paths.insert(asset.asset_path.clone()) {
                    assets.push(asset);
                }
            }
        }
        Ok(rewrite_url)
    })
    .unwrap_or_else(|_| markdown.to_owned());

    (rewritten, assets)
}

/// Rewrites local `asset://` / `asset.localhost` references inside exported Markdown/HTML to relative
/// `./assets/<filename>` paths so the exported bundle is portable.
pub(super) fn rewrite_bundle_asset_references(
    content: &str,
    exported_assets: &[(StagedPublishAsset, String)],
) -> String {
    let mut out = content.to_owned();
    for (asset, rel_path) in exported_assets {
        let path = Path::new(&asset.asset_path);
        if let Ok(webview_url) = to_webview_url(path) {
            out = out.replace(&webview_url, rel_path);
        }
        let encoded = utf8_percent_encode(&asset.asset_path, URI_COMPONENT_ENCODE).to_string();
        for prefix in ASSET_URL_PREFIXES {
            let candidate = format!("{prefix}{encoded}");
            out = out.replace(&candidate, rel_path);
        }
    }
    out
}
