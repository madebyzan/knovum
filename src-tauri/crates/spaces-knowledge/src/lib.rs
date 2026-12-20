pub mod annotations;
pub mod chunk_store;
pub mod contracts;
pub mod derivation_ownership;
pub mod enrichment_plan;
pub mod events;
pub mod grounding;
pub mod health;
pub mod indexing;
pub mod input_revision;
pub mod invalidation;
pub mod object_references;
pub mod object_types;
pub mod projection;
pub mod provenance;
pub mod relations;
pub mod retrieval;
pub mod revision;
pub mod search_plan;
pub mod semantic_nodes;
pub mod validation;
pub mod video_edit_model;
pub mod wikilinks;

#[cfg(test)]
pub(crate) mod test_fixtures;

use std::sync::Arc;

use knovum_ai::AiRuntime;
use knovum_foundation::{app_paths::AppPaths, host_ports::MaintenanceGate};
use sqlx::SqlitePool;

#[derive(Clone)]
pub struct KnowledgeRuntime(Arc<KnowledgeRuntimeInner>);

struct KnowledgeRuntimeInner {
    paths: Arc<dyn AppPaths>,
    maintenance_gate: Arc<dyn MaintenanceGate>,
    ai: AiRuntime,
}

impl KnowledgeRuntime {
    pub fn new(
        paths: Arc<dyn AppPaths>,
        maintenance_gate: Arc<dyn MaintenanceGate>,
        ai: AiRuntime,
    ) -> Self {
        Self(Arc::new(KnowledgeRuntimeInner {
            paths,
            maintenance_gate,
            ai,
        }))
    }

    pub fn paths(&self) -> &dyn AppPaths {
        self.0.paths.as_ref()
    }

    pub fn shared_paths(&self) -> Arc<dyn AppPaths> {
        Arc::clone(&self.0.paths)
    }

    pub fn ai(&self) -> &AiRuntime {
        &self.0.ai
    }

    pub fn maintenance_gate(&self) -> &dyn MaintenanceGate {
        self.0.maintenance_gate.as_ref()
    }

    pub async fn pool(&self) -> Result<&'static SqlitePool, String> {
        knovum_spaces_db::pool(self.0.paths.as_ref(), self.0.maintenance_gate.as_ref()).await
    }
}
