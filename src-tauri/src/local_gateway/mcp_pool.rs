use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
};
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use super::contracts::GatewayClient;
use crate::spaces::agent_mcp_server::SpaceMcpServer;

struct CachedMcpService {
    policy_digest: String,
    cancellation: CancellationToken,
    service: Arc<StreamableHttpService<SpaceMcpServer, LocalSessionManager>>,
}

#[derive(Clone, Default)]
pub(super) struct McpServicePool {
    entries: Arc<Mutex<HashMap<String, CachedMcpService>>>,
}

impl McpServicePool {
    pub(super) fn resolve_service(
        &self,
        app: &AppHandle,
        client: &GatewayClient,
    ) -> Arc<StreamableHttpService<SpaceMcpServer, LocalSessionManager>> {
        let digest = policy_digest(client);
        let mut guard = self
            .entries
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(existing) = guard.get(&client.id) {
            if existing.policy_digest == digest && !existing.cancellation.is_cancelled() {
                return Arc::clone(&existing.service);
            }
            existing.cancellation.cancel();
        }
        let cancellation = CancellationToken::new();
        let app_handle = app.clone();
        let policy = client.to_mcp_policy();
        let service = Arc::new(StreamableHttpService::new(
            move || {
                Ok(SpaceMcpServer::for_external_client(
                    app_handle.clone(),
                    policy.clone(),
                ))
            },
            Default::default(),
            StreamableHttpServerConfig::default().with_cancellation_token(cancellation.clone()),
        ));
        guard.insert(
            client.id.clone(),
            CachedMcpService {
                policy_digest: digest,
                cancellation,
                service: Arc::clone(&service),
            },
        );
        service
    }

    pub(super) fn evict(&self, client_id: &str) {
        let mut guard = self
            .entries
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(removed) = guard.remove(client_id) {
            removed.cancellation.cancel();
        }
    }

    pub(super) fn clear(&self) {
        let mut guard = self
            .entries
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        for (_, entry) in guard.drain() {
            entry.cancellation.cancel();
        }
    }
}

fn policy_digest(client: &GatewayClient) -> String {
    format!(
        "{}:{}:{}:{:?}",
        client.updated_at,
        client.name,
        client.access_level.as_str(),
        client.allowed_space_ids
    )
}
