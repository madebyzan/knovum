use std::sync::Arc;

use knovum_foundation_core::app_paths::AppPaths;

use super::{
    coordinator::{complete, Installation, InstallationState},
    locks::resource_lock,
};
use crate::{
    models::{self, snapshots::SnapshotKind},
    preparation_progress::{ResourcePreparationProgress, ResourcePreparationStage},
};

pub(super) fn start(
    paths: Arc<dyn AppPaths>,
    snapshot: SnapshotKind,
    installation: Arc<Installation>,
) {
    tokio::spawn(async move {
        let outcome = run(paths.as_ref(), snapshot, &installation).await;
        let state = match outcome {
            Ok(()) => InstallationState::Progress(ResourcePreparationProgress {
                stage: ResourcePreparationStage::Ready,
                downloaded: snapshot.total_bytes(),
                total: Some(snapshot.total_bytes()),
                percent: Some(100),
            }),
            Err(error) => InstallationState::Failed(error.into()),
        };
        complete(snapshot, &installation, state);
    });
}

async fn run(
    paths: &dyn AppPaths,
    snapshot: SnapshotKind,
    installation: &Installation,
) -> Result<(), String> {
    if models::installation::ready(paths, snapshot)? {
        return Ok(());
    }
    let lock = resource_lock(snapshot)?;
    let _exclusive = tokio::select! {
        biased;
        _ = installation.cancellation.cancelled() => {
            return Err("Model preparation cancelled".to_string());
        }
        guard = lock.write_owned() => guard,
    };
    if models::installation::ready(paths, snapshot)? {
        return Ok(());
    }
    models::installation::install(
        paths,
        snapshot,
        &mut |update| {
            installation.publish(InstallationState::Progress(update));
        },
        &installation.cancellation,
    )
    .await
}
