pub(crate) mod approvals;
mod commands;

use std::sync::Arc;

use knovum_ai::{AiHostHooks, AiRuntime, BoundedImageFetcher, EventSink, PublicMediaHost};
use knovum_foundation::app_error::{AppError, AppResult};
use tauri::{ipc::Channel, plugin::TauriPlugin, AppHandle, Manager, Runtime, Wry};

use crate::foundation::tauri_paths::{
    OwnedTauriAppPaths, OwnedTauriMaintenanceGate, OwnedTauriSettingsStore,
};
use crate::secrets::HostSecretStore;

struct HostPublicMedia;

#[async_trait::async_trait]
impl PublicMediaHost for HostPublicMedia {
    async fn available(&self) -> bool {
        crate::object_storage::available().await
    }

    async fn upload_media(&self, bytes: Vec<u8>, content_type: &str) -> AppResult<String> {
        crate::object_storage::upload_media(bytes, content_type).await
    }
}

struct HostImageFetcher;

#[async_trait::async_trait]
impl BoundedImageFetcher for HostImageFetcher {
    async fn capture_image_bounded(
        &self,
        url: &str,
        max_bytes: usize,
        allowed_host_suffix: &'static str,
    ) -> Result<(String, String, Vec<u8>), String> {
        crate::web_capture::capture_image_bounded(url, max_bytes, allowed_host_suffix)
            .await
            .map(|(final_url, mime, bytes)| (final_url.to_string(), mime.to_string(), bytes))
    }
}

struct HostExternalAgentGate<R: Runtime = Wry>(AppHandle<R>);

#[async_trait::async_trait]
impl<R: Runtime> knovum_foundation::host_ports::ReadinessGate for HostExternalAgentGate<R> {
    async fn ready(&self) -> Result<(), String> {
        crate::external_agents::ready(&self.0).await
    }
}

pub(crate) fn runtime<R: Runtime>(app: &AppHandle<R>) -> AiRuntime {
    if let Some(managed) = app.try_state::<AiRuntime>() {
        return managed.inner().clone();
    }
    AiRuntime::new(
        OwnedTauriAppPaths::shared(app),
        OwnedTauriSettingsStore::settings(app),
        OwnedTauriMaintenanceGate::shared(app),
        Arc::new(HostExternalAgentGate(app.clone())),
    )
}

pub(crate) fn channel_sink<T: serde::Serialize + Send + Sync + 'static>(
    channel: Channel<T>,
) -> EventSink<T> {
    Arc::new(move |event| {
        channel
            .send(event)
            .map_err(|error| AppError::internal(error.to_string()))
    })
}

pub(crate) async fn await_runtime(app: &AppHandle) -> Result<(), String> {
    runtime(app).await_runtime().await
}

pub fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("ai")
        .setup(|app, _api| {
            knovum_ai::configure_host(AiHostHooks {
                secrets: HostSecretStore::shared(),
                media_host: Arc::new(HostPublicMedia),
                image_fetcher: Arc::new(HostImageFetcher),
            });
            app.manage(AiRuntime::new(
                OwnedTauriAppPaths::shared(app),
                OwnedTauriSettingsStore::settings(app),
                OwnedTauriMaintenanceGate::shared(app),
                Arc::new(HostExternalAgentGate(app.clone())),
            ));
            Ok(())
        })
        .on_event(|app, event| {
            if matches!(event, tauri::RunEvent::Ready) {
                let rt = runtime(app);
                let _ = knovum_ai::remote_registry::load_cached(&rt);
                tauri::async_runtime::spawn(async move {
                    let sync_rt = rt.clone();
                    tokio::spawn(async move {
                        let _ = knovum_ai::remote_registry::sync(&sync_rt).await;
                    });
                    if let Err(error) = rt.await_runtime().await {
                        log::error!("AI runtime initialization failed: {error}");
                    }
                });
            }
            if matches!(event, tauri::RunEvent::Exit) {
                tauri::async_runtime::block_on(knovum_ai::local_runtime::shutdown());
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::await_runtime,
            commands::cancel_job,
            commands::detect_external_agent_installations,
            commands::detect_local_ollama_models,
            commands::list_external_agent_descriptors,
            commands::get_model_spec,
            commands::list_provider_descriptors,
            commands::sync_remote_registry,
            commands::fetch_provider_models,
            commands::probe_provider_connection,
            commands::respond_agent_approval,
            commands::prepare_narration_script_stream,
            commands::transform_editor_text_stream,
            commands::translate_text_stream,
            commands::validate_model_settings,
            commands::get_token_usage_report,
        ])
        .build()
}
