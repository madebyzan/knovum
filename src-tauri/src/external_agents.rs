pub use knovum_external_agents::{
    artifacts, contracts, conversation, discovery, prompt, session, ExternalAgentKind,
};

use tauri::{AppHandle, Manager, Runtime};

use crate::foundation::tauri_paths::TauriAppPaths;

#[derive(Default)]
struct ExternalAgentInitialization(tokio::sync::OnceCell<()>);

pub(crate) fn install(app: &AppHandle) {
    app.manage(ExternalAgentInitialization::default());
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = ready(&app).await {
            log::error!("External Agent runtime initialization failed: {error}");
        }
    });
}

pub(crate) async fn ready<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    if let Some(state) = app.try_state::<ExternalAgentInitialization>() {
        return state
            .0
            .get_or_try_init(|| async {
                crate::foundation::maintenance_gate::ready(app).await?;
                knovum_external_agents::task::discard_interrupted(&TauriAppPaths(app))
                    .map_err(|error| error.to_string())
            })
            .await
            .copied();
    }
    crate::foundation::maintenance_gate::ready(app).await?;
    knovum_external_agents::task::discard_interrupted(&TauriAppPaths(app))
        .map_err(|error| error.to_string())
}

pub(crate) mod task {
    use std::path::PathBuf;

    use tauri::AppHandle;
    use tokio_util::sync::CancellationToken;

    use crate::foundation::{app_error::AppResult, tauri_paths::TauriAppPaths};
    pub(crate) use knovum_external_agents::task::{ArtifactFormat, ProgressCallback};
    use knovum_external_agents::ExternalAgentKind;

    pub(crate) async fn artifact(
        app: &AppHandle,
        kind: ExternalAgentKind,
        instruction: String,
        sources: Vec<PathBuf>,
        format: ArtifactFormat,
        cancellation: CancellationToken,
        on_progress: Option<ProgressCallback>,
    ) -> AppResult<Vec<u8>> {
        super::ready(app).await?;
        knovum_external_agents::task::artifact(
            &TauriAppPaths(app),
            kind,
            instruction,
            sources,
            format,
            cancellation,
            on_progress,
        )
        .await
    }
}
