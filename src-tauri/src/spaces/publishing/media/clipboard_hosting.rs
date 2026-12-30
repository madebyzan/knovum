use std::path::Path;

use futures::future::try_join_all;
use tauri::AppHandle;

use super::super::contracts::{PublishAssetKind, StagedPublishAsset};
use super::super::requests::{HostPublishClipboardRequest, HostedPublishClipboardResult};
use super::super::sources::markdown_assets::rewrite_bundle_asset_references;
use super::assets;
use crate::foundation::app_error::{AppError, AppErrorCode};

const MAX_HOSTED_CLIPBOARD_IMAGES: usize = 20;

fn contains_local_asset_url(content: &str) -> bool {
    content.contains("asset://") || content.contains("asset.localhost/")
}

fn references_asset(content: &str, asset: &StagedPublishAsset) -> bool {
    let probe =
        rewrite_bundle_asset_references(content, &[(asset.clone(), "__PROBE__".to_owned())]);
    probe != content
}

pub(crate) async fn host_clipboard_payload(
    app: &AppHandle,
    request: HostPublishClipboardRequest,
) -> Result<HostedPublishClipboardResult, AppError> {
    if !contains_local_asset_url(&request.body_html)
        && !contains_local_asset_url(&request.body_markdown)
    {
        return Ok(HostedPublishClipboardResult {
            body_html: request.body_html,
            body_markdown: request.body_markdown,
            hosted_count: 0,
        });
    }

    if !crate::object_storage::available().await {
        return Ok(HostedPublishClipboardResult {
            body_html: request.body_html,
            body_markdown: request.body_markdown,
            hosted_count: 0,
        });
    }

    let app_handle = app.clone();
    let approved = request.approved_assets;
    let verified = crate::foundation::blocking::run(move || {
        assets::validate_approved_assets(&app_handle, &approved)
    })
    .await
    .map_err(|error| AppError::new(AppErrorCode::InvalidArgument, error))?;

    let referenced_images: Vec<StagedPublishAsset> = verified
        .into_iter()
        .filter(|asset| {
            asset.kind == PublishAssetKind::Image
                && (references_asset(&request.body_html, asset)
                    || references_asset(&request.body_markdown, asset))
        })
        .take(MAX_HOSTED_CLIPBOARD_IMAGES)
        .collect();

    if referenced_images.is_empty() {
        return Ok(HostedPublishClipboardResult {
            body_html: request.body_html,
            body_markdown: request.body_markdown,
            hosted_count: 0,
        });
    }

    let hosted_pairs = try_join_all(referenced_images.into_iter().map(|asset| async move {
        let bytes = tokio::fs::read(Path::new(&asset.asset_path))
            .await
            .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))?;
        let public_url = crate::object_storage::upload_media(bytes, &asset.mime_type).await?;
        Ok::<(StagedPublishAsset, String), AppError>((asset, public_url))
    }))
    .await?;

    let hosted_count = hosted_pairs.len() as u32;
    let body_html = rewrite_bundle_asset_references(&request.body_html, &hosted_pairs);
    let body_markdown = rewrite_bundle_asset_references(&request.body_markdown, &hosted_pairs);

    Ok(HostedPublishClipboardResult {
        body_html,
        body_markdown,
        hosted_count,
    })
}
