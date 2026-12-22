use tauri::AppHandle;

use crate::foundation::desktop_tasks::{DesktopTask, DesktopTaskCategory, DesktopTaskState};
use knovum_local_resources::preparation_progress::ResourcePreparationState;

fn resource_desktop_tasks() -> Result<Vec<DesktopTask>, String> {
    knovum_local_resources::preparation::list()?
        .into_iter()
        .map(|task| {
            Ok(DesktopTask {
                id: task.job_id,
                state: match task.state {
                    ResourcePreparationState::Queued => DesktopTaskState::Queued,
                    ResourcePreparationState::Preparing => DesktopTaskState::Running,
                    ResourcePreparationState::Ready => DesktopTaskState::Succeeded,
                    ResourcePreparationState::Failed => DesktopTaskState::Failed,
                    ResourcePreparationState::Cancelled => DesktopTaskState::Cancelled,
                },
                progress: task.progress.percent,
                started_at: i64::try_from(task.started_at)
                    .map_err(|_| "invalid resource task timestamp")?,
                category: DesktopTaskCategory::ModelDownload,
                space_id: None,
                space_title: None,
                node_id: None,
                conversation_id: None,
                batch_key: None,
            })
        })
        .collect()
}

pub(super) fn install(app: &AppHandle) {
    let resources_app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut changes = knovum_local_resources::preparation::subscribe();
        loop {
            let projection = resource_desktop_tasks();
            match projection.and_then(|tasks| {
                crate::desktop::tasks::publish(&resources_app, "resources", tasks)
            }) {
                Ok(()) => {}
                Err(error) => log::error!("resource desktop task projection failed: {error}"),
            }
            if changes.changed().await.is_err() {
                return;
            }
        }
    });
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = crate::spaces::await_runtime(&app).await {
            log::error!("desktop task observation blocked by Space startup: {error}");
            return;
        }
        let mut changes = crate::spaces::runs::subscribe_to_changes();
        loop {
            let projection = async {
                let pool = crate::spaces::db::pool(&app).await?;
                let mut tasks = crate::spaces::runs::desktop_tasks(pool).await?;
                tasks.extend(crate::spaces::enrichment::jobs::desktop_tasks(pool).await?);
                crate::desktop::tasks::publish(&app, "spaces", tasks)
            }
            .await;
            if let Err(error) = projection {
                log::error!("Space desktop task projection failed: {error}");
            }
            if changes.changed().await.is_err() {
                return;
            }
            // Coalesce committed changes; execution and recovery remain feature-owned.
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
    });
}
