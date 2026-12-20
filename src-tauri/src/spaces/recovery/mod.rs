mod dispatch;

use crate::foundation::app_error::AppError;
use tauri::{AppHandle, Manager};
use tokio::sync::OnceCell;

#[derive(Default)]
pub(super) struct SpaceRuntimeInitialization(OnceCell<Result<(), String>>);

pub(super) fn start(app: AppHandle) {
    app.manage(SpaceRuntimeInitialization::default());
    super::external_conversations::register_mcp_starter(
        super::agent_mcp_server::agent_server::start_boxed,
    );
    tauri::async_runtime::spawn(async move {
        match ready(&app).await {
            Ok(()) => {
                super::runs::start_scheduler(app.clone(), dispatch::hooks());
                super::knowledge::retrieval::retired_generations::start(super::knowledge::runtime(
                    &app,
                ));
                super::enrichment::jobs::scheduler::start(app.clone());
                super::structure::reclamation::start(app.clone());
                super::conversations::recover_tasks(app.clone());
                super::external_conversations::recover(app.clone());
                knovum_ai::models::profile::prepare(crate::ai::runtime(&app));
            }
            Err(error) => log::error!("Space runtime initialization failed: {error}"),
        }
    });
}

#[tauri::command]
pub async fn await_space_runtime(app: AppHandle) -> Result<(), AppError> {
    Ok(ready(&app).await?)
}

pub(crate) async fn ready(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<SpaceRuntimeInitialization>();
    state.0.get_or_init(|| recover(app)).await.clone()
}

async fn recover(app: &AppHandle) -> Result<(), String> {
    crate::foundation::maintenance_gate::ready(app).await?;
    let extensions_runtime = crate::extensions::runtime(app);
    let ((), (), pool) = tokio::try_join!(
        async {
            crate::ai::await_runtime(app)
                .await
                .map_err(|error| error.to_string())
        },
        knovum_extensions::recovery::ready(&extensions_runtime),
        super::db::pool(app),
    )?;
    super::derivation::image_operations::discard_interrupted(app)?;
    super::knowledge::retrieval::invalidation_outbox::drain(&super::knowledge::runtime(app), pool)
        .await?;
    super::enrichment::recovery::reconcile_interrupted_work(app).await?;
    super::assets::import::mcp_resource::discard_interrupted(app)?;
    super::speech_studio::reconcile_interrupted(app).await?;
    super::agent_artifacts::recovery::discard_orphaned_workspaces(app).await?;
    super::derivation::reconcile_interrupted(app).await?;
    super::package::reconcile(app).await?;
    super::conversations::tool_operations::recover(pool).await?;
    let retained: Vec<String> = sqlx::query_scalar("SELECT json_extract(input_snapshot,'$.extensions.id') FROM spaces_runs WHERE completed_at IS NULL AND json_extract(input_snapshot,'$.extensions.id') IS NOT NULL")
        .fetch_all(pool).await.map_err(super::db::sql_error)?;
    knovum_extensions::recovery::reconcile_snapshots(&crate::extensions::runtime(app), &retained)
        .await?;
    Ok(())
}
