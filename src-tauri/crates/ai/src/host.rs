use std::sync::{Arc, OnceLock};

use knovum_foundation::{
    app_error::{AppError, AppResult},
    app_paths::AppPaths,
    host_ports::{MaintenanceGate, ReadinessGate, SecretStore},
    settings_store::SettingsStore,
};

#[async_trait::async_trait]
pub trait PublicMediaHost: Send + Sync {
    async fn available(&self) -> bool;
    async fn upload_media(&self, bytes: Vec<u8>, content_type: &str) -> AppResult<String>;
}

#[async_trait::async_trait]
pub trait BoundedImageFetcher: Send + Sync {
    async fn capture_image_bounded(
        &self,
        url: &str,
        max_bytes: usize,
        allowed_host_suffix: &'static str,
    ) -> Result<(String, String, Vec<u8>), String>;
}

pub struct AiHostHooks {
    pub secrets: Arc<dyn SecretStore>,
    pub media_host: Arc<dyn PublicMediaHost>,
    pub image_fetcher: Arc<dyn BoundedImageFetcher>,
}

static HOST_HOOKS: OnceLock<AiHostHooks> = OnceLock::new();

pub fn configure_host(hooks: AiHostHooks) {
    if HOST_HOOKS.set(hooks).is_err() {
        log::warn!("AI host services were already configured; ignoring duplicate registration");
    }
}

pub(crate) fn host_hooks() -> Result<&'static AiHostHooks, String> {
    HOST_HOOKS
        .get()
        .ok_or_else(|| "AI host services are not initialized".to_owned())
}

pub(crate) async fn read_secret(key: &str) -> Result<Option<String>, String> {
    host_hooks()?.secrets.read_secret(key).await
}

pub(crate) async fn media_host_available() -> bool {
    match host_hooks() {
        Ok(hooks) => hooks.media_host.available().await,
        Err(_) => false,
    }
}

pub(crate) async fn upload_public_media(bytes: Vec<u8>, content_type: &str) -> AppResult<String> {
    let hooks = host_hooks().map_err(AppError::internal)?;
    hooks.media_host.upload_media(bytes, content_type).await
}

pub(crate) async fn capture_image_bounded(
    url: &str,
    max_bytes: usize,
    allowed_host_suffix: &'static str,
) -> Result<(String, String, Vec<u8>), String> {
    host_hooks()?
        .image_fetcher
        .capture_image_bounded(url, max_bytes, allowed_host_suffix)
        .await
}

#[derive(Clone)]
pub struct AiRuntime(Arc<AiRuntimeInner>);

struct AiRuntimeInner {
    initialization: tokio::sync::OnceCell<()>,
    paths: Arc<dyn AppPaths>,
    settings: Arc<dyn SettingsStore>,
    maintenance_gate: Arc<dyn MaintenanceGate>,
    external_agent_gate: Arc<dyn ReadinessGate>,
}

impl AiRuntime {
    pub fn new(
        paths: Arc<dyn AppPaths>,
        settings: Arc<dyn SettingsStore>,
        maintenance_gate: Arc<dyn MaintenanceGate>,
        external_agent_gate: Arc<dyn ReadinessGate>,
    ) -> Self {
        Self(Arc::new(AiRuntimeInner {
            initialization: tokio::sync::OnceCell::new(),
            paths,
            settings,
            maintenance_gate,
            external_agent_gate,
        }))
    }

    pub fn paths(&self) -> &dyn AppPaths {
        self.0.paths.as_ref()
    }

    pub fn shared_paths(&self) -> Arc<dyn AppPaths> {
        Arc::clone(&self.0.paths)
    }

    pub fn settings(&self) -> &dyn SettingsStore {
        self.0.settings.as_ref()
    }

    pub fn maintenance_gate(&self) -> &dyn MaintenanceGate {
        self.0.maintenance_gate.as_ref()
    }

    pub async fn external_agent_ready(&self) -> Result<(), String> {
        self.0.external_agent_gate.ready().await
    }

    pub async fn await_runtime(&self) -> Result<(), String> {
        self.0
            .initialization
            .get_or_try_init(|| async {
                self.0.maintenance_gate.ready().await?;
                crate::usage::initialize(self).await
            })
            .await
            .copied()
    }
}
