pub(in crate::spaces) mod access;
pub(crate) mod audio;
pub(crate) mod canvas_thumbnail;
pub(crate) mod commands;
pub(crate) mod external_open;
pub(crate) mod files;
pub(crate) mod image;
pub(crate) mod image_tensors;
pub(crate) mod import;
pub(crate) mod kind;
pub(crate) mod media_analysis;
pub(crate) mod node_payload;
pub(crate) mod preview_paths;
pub(crate) mod published_asset;
pub(crate) mod reclamation;
mod references;
pub(crate) mod resolved_node_asset;
pub(crate) mod transcription;
pub(crate) mod transfer;
pub(crate) mod video_frame;

use std::path::Path;

use serde::Serialize;

use super::knowledge::indexing::KnowledgeChunkSeed;
use kind::{AssetKind, PreparedAssetState};
use knovum_media::file_inspection::InspectedFile;

#[derive(Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct PreparedAsset {
    pub(crate) name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) path: Option<String>,
    pub(crate) kind: AssetKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) preview_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) preview_language: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) preview_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) extracted_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) size_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) modified_at: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) source_revision: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) processing_state: Option<PreparedAssetState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) intrinsic_width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) intrinsic_height: Option<u32>,
    #[serde(skip)]
    #[ts(skip)]
    pub(crate) knowledge_chunks: Option<Vec<KnowledgeChunkSeed>>,
    #[serde(skip)]
    #[ts(skip)]
    pub(crate) document_coverage: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub(crate) entries: Option<Vec<knovum_media::file_inspection::ArchiveMember>>,
}

/// Shared post-acquisition mapping for imported copies, recordings and resource inspection.
/// Audio analysis is a durable node job, not document/thumbnail enrichment.
pub(crate) fn snapshot_to_imported(
    snapshot: InspectedFile,
    revision: String,
) -> Result<PreparedAsset, String> {
    let kind = AssetKind::from_node_kind(snapshot.kind)?;
    let geometry = if kind == AssetKind::Image {
        import::geometry::visual_geometry(Path::new(&snapshot.path), "image")?
    } else {
        None
    };
    Ok(PreparedAsset {
        name: snapshot.name,
        path: Some(snapshot.path),
        kind,
        text: None,
        preview_text: snapshot.preview_text,
        preview_language: snapshot.preview_language,
        preview_path: None,
        extracted_text: None,
        size_bytes: Some(snapshot.size_bytes),
        modified_at: Some(snapshot.modified_at),
        source_revision: Some(revision),
        processing_state: None,
        intrinsic_width: geometry.map(|value| value.0),
        intrinsic_height: geometry.map(|value| value.1),
        knowledge_chunks: None,
        document_coverage: None,
        entries: snapshot.entries,
    })
}

pub(crate) use access::asset_directory;

pub(crate) use access::{
    authorize_canvas_thumbnail, authorize_destination, authorize_edited_image_preview,
    authorize_media_source, authorize_source, authorize_spaces_asset,
};
pub(crate) use reclamation::{
    referenced_paths_for_nodes, referenced_paths_for_space, unreferenced_paths,
    unreferenced_paths_in_transaction,
};
pub(crate) use references::{
    rewrite_node_asset_paths, visit_asset_references, AssetReference, PACKAGE_ASSET_PREFIX,
};

pub(crate) const ASSET_PROCESSING_CANCELLED: &str = "space-asset-processing-cancelled";

pub(crate) fn ensure_active(
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<(), String> {
    if cancellation.is_cancelled() {
        Err(ASSET_PROCESSING_CANCELLED.to_owned())
    } else {
        Ok(())
    }
}

pub(crate) fn processing_error(message: String) -> crate::foundation::app_error::AppError {
    if message == ASSET_PROCESSING_CANCELLED {
        crate::foundation::app_error::AppError::new(
            crate::foundation::app_error::AppErrorCode::SpaceAssetProcessingCancelled,
            "Asset processing cancelled",
        )
    } else {
        message.into()
    }
}
