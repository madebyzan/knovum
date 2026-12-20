pub mod availability;
pub mod connector_lifecycle;
mod connector_requirements;
mod connectors;
mod content;
pub mod contracts;
mod database;
pub mod mcp;
pub mod mcp_commands;
pub mod mcp_invocation;
mod mcp_protocol;
pub mod plugin_lifecycle;
mod plugin_packages;
pub mod plugins;
pub mod reclamation;
pub mod recovery;
pub mod skill_commands;
mod skills;
pub mod snapshots;

use std::{collections::HashMap, sync::Arc};

use knovum_foundation_core::{
    app_paths::AppPaths,
    host_services::{ExternalOpener, MaintenanceGate, SecretStore},
    job_registry::JobAdmissionReservation,
};
use sqlx::{migrate::Migrator, SqlitePool};
use tokio::sync::{Mutex, OnceCell};

#[derive(Clone)]
pub struct ExtensionRuntime(Arc<ExtensionRuntimeInner>);

struct ExtensionRuntimeInner {
    state: ExtensionState,
    paths: Arc<dyn AppPaths>,
    secrets: Arc<dyn SecretStore>,
    opener: Arc<dyn ExternalOpener>,
    maintenance_gate: Arc<dyn MaintenanceGate>,
}

impl ExtensionRuntime {
    pub fn new(
        paths: Arc<dyn AppPaths>,
        secrets: Arc<dyn SecretStore>,
        opener: Arc<dyn ExternalOpener>,
        maintenance_gate: Arc<dyn MaintenanceGate>,
    ) -> Self {
        Self(Arc::new(ExtensionRuntimeInner {
            state: ExtensionState::default(),
            paths,
            secrets,
            opener,
            maintenance_gate,
        }))
    }

    pub(crate) fn state(&self) -> &ExtensionState {
        &self.0.state
    }

    pub(crate) fn paths(&self) -> &dyn AppPaths {
        self.0.paths.as_ref()
    }

    pub(crate) fn secrets(&self) -> &dyn SecretStore {
        self.0.secrets.as_ref()
    }

    pub(crate) fn opener(&self) -> &dyn ExternalOpener {
        self.0.opener.as_ref()
    }

    pub(crate) fn maintenance_gate(&self) -> &dyn MaintenanceGate {
        self.0.maintenance_gate.as_ref()
    }

    pub async fn shutdown(&self) {
        self.state().shutdown.cancel();
        mcp::sessions::shutdown(self).await;
        self.state().oauth_clients.lock().await.clear();
    }
}

#[derive(Default)]
pub(crate) struct ExtensionState {
    shutdown: tokio_util::sync::CancellationToken,
    database: OnceCell<SqlitePool>,
    recovery: OnceCell<Result<(), String>>,
    content_lock: Mutex<()>,
    sessions: Mutex<mcp::sessions::Sessions>,
    credential_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    account_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    /// The authorization attempt in flight per account, as `(attempt id, the user's cancel)`.
    authorizations: Mutex<HashMap<String, (String, tokio_util::sync::CancellationToken)>>,
    oauth_clients: Mutex<
        HashMap<
            String,
            rmcp::transport::auth::AuthClient<mcp_protocol::http_client::BoundedHttpClient>,
        >,
    >,
}

pub fn migrator() -> &'static Migrator {
    database::migrator()
}

pub fn reserve_plugin_operations_for_maintenance() -> Result<JobAdmissionReservation, String> {
    plugins::operations::reserve_maintenance()
}

#[cfg(test)]
mod tests;
