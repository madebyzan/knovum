pub(crate) mod commands;

use tauri::{AppHandle, Runtime};

use crate::foundation::tauri_paths::{OwnedTauriAppPaths, OwnedTauriMaintenanceGate};

pub use knovum_spaces_knowledge::{
    annotations, chunk_store, contracts, derivation_ownership, enrichment_plan, events, grounding,
    health, indexing, input_revision, invalidation, object_references, object_types, provenance,
    relations, retrieval, revision, search_plan, semantic_nodes, validation, wikilinks,
    KnowledgeRuntime,
};

pub(crate) fn runtime<R: Runtime>(app: &AppHandle<R>) -> KnowledgeRuntime {
    KnowledgeRuntime::new(
        OwnedTauriAppPaths::shared(app),
        OwnedTauriMaintenanceGate::shared(app),
        crate::ai::runtime(app),
    )
}
