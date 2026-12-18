use tauri::{AppHandle, Runtime};

use super::{LocalModelAvailability, LocalModelId, MODELS};
use crate::local_resources::{
    model_metadata, model_selection,
    models::{self, catalog, snapshots::SnapshotKind},
    system_memory,
};

pub(crate) fn list<R: Runtime>(app: &AppHandle<R>) -> Result<Vec<LocalModelAvailability>, String> {
    MODELS.iter().map(|&id| inspect(app, id)).collect()
}

pub(crate) fn inspect<R: Runtime>(
    app: &AppHandle<R>,
    model_id: LocalModelId,
) -> Result<LocalModelAvailability, String> {
    let metadata = model_metadata::metadata(model_id);
    let snapshot = model_id
        .snapshot()
        .ok_or("Local model is unavailable on this platform")?;
    let parts = snapshot
        .models()
        .iter()
        .map(|kind| models::status(app, catalog::descriptor(*kind)))
        .collect::<Result<Vec<_>, _>>()?;
    let usable_memory = system_memory::physical_memory().ok();
    let transcription = model_selection::transcription(app)?;
    Ok(LocalModelAvailability {
        id: model_id,
        name: metadata.name,
        capability: metadata.capability,
        operations: metadata.operations,
        reference_transcript: metadata.reference_transcript,
        reference_duration: metadata.reference_duration,
        group: model_id.group(),
        selected: model_selection::is_selected(app, model_id)?,
        selectable: model_selection::is_selectable(model_id),
        essential: model_id.is_essential(transcription),
        fixed: matches!(
            model_id,
            LocalModelId::Qwen3Embedding | LocalModelId::PpOcrV6Small
        ),
        total_bytes: snapshot.total_bytes(),
        installed_bytes: parts.iter().filter_map(|part| part.size_bytes).sum(),
        installed: parts.iter().any(|part| part.installed),
        verified: parts.iter().all(|part| part.verified),
        memory_advisory_bytes: metadata.memory.advisory_bytes(usable_memory),
    })
}

pub(super) fn transcription_snapshot(model: LocalModelId) -> SnapshotKind {
    let variant = match model {
        LocalModelId::WhisperTiny => catalog::WhisperVariant::Tiny,
        LocalModelId::WhisperBase => catalog::WhisperVariant::Base,
        LocalModelId::WhisperSmall => catalog::WhisperVariant::Small,
        LocalModelId::WhisperMedium => catalog::WhisperVariant::Medium,
        LocalModelId::WhisperMediumFull => catalog::WhisperVariant::MediumFull,
        LocalModelId::WhisperLargeV3TurboQ8 => catalog::WhisperVariant::LargeV3TurboQ8,
        LocalModelId::WhisperLargeV3Turbo => catalog::WhisperVariant::LargeV3Turbo,
        LocalModelId::WhisperLargeV3 => catalog::WhisperVariant::LargeV3,
        _ => unreachable!("The catalog owns supported transcription models"),
    };
    SnapshotKind::Whisper(variant)
}
