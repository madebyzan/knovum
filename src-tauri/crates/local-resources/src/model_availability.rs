use knovum_foundation_core::{app_paths::AppPaths, settings_store::SettingsStore};

use super::{
    manifest,
    model_catalog::{LocalModelAvailability, LocalModelId, MODELS},
    model_selection,
    models::{self, catalog},
    system_memory,
};

pub fn list(
    paths: &dyn AppPaths,
    settings: &dyn SettingsStore,
) -> Result<Vec<LocalModelAvailability>, String> {
    MODELS
        .iter()
        .map(|&id| inspect(paths, settings, id))
        .collect()
}

pub fn inspect(
    paths: &dyn AppPaths,
    settings: &dyn SettingsStore,
    model_id: LocalModelId,
) -> Result<LocalModelAvailability, String> {
    let metadata = manifest::metadata_for(model_id);
    let snapshot = model_id
        .snapshot()
        .ok_or("Local model is unavailable on this platform")?;
    let parts = snapshot
        .models()
        .iter()
        .map(|kind| models::status(paths, catalog::descriptor(*kind)))
        .collect::<Result<Vec<_>, _>>()?;
    let usable_memory = system_memory::physical_memory().ok();
    let transcription = model_selection::transcription(settings)?;
    Ok(LocalModelAvailability {
        id: model_id,
        name: metadata.name,
        capability: metadata.capability,
        operations: metadata.operations,
        reference_transcript: metadata.reference_transcript,
        reference_duration: metadata.reference_duration,
        group: model_id.group(),
        selected: model_selection::is_selected(settings, model_id)?,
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
