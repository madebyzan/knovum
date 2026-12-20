use std::{
    future::Future,
    sync::{Arc, LazyLock, Mutex},
};

use knovum_foundation_core::{
    app_error::{AppError, AppErrorCode, AppResult},
    job_registry::{JobAdmissionReservation, JobLease, JobRegistry},
};
use tokio_util::sync::CancellationToken;

use super::super::contracts::PluginOperationStage;

pub type PluginStageObserver = Arc<dyn Fn(PluginOperationStage) + Send + Sync>;

struct Control {
    cancellation: CancellationToken,
    committing: Mutex<bool>,
}

fn registry() -> &'static JobRegistry<Arc<Control>> {
    static REGISTRY: LazyLock<JobRegistry<Arc<Control>>> =
        LazyLock::new(|| JobRegistry::new("Plugin operation"));
    &REGISTRY
}

pub fn reserve_maintenance() -> Result<JobAdmissionReservation, String> {
    registry().reserve_maintenance()
}

pub struct PluginOperation {
    control: Arc<Control>,
    progress: PluginStageObserver,
    _lease: JobLease<Arc<Control>>,
}

impl PluginOperation {
    pub fn begin(
        job_id: &str,
        progress: PluginStageObserver,
        parent: &CancellationToken,
    ) -> AppResult<Self> {
        if job_id.trim().is_empty() {
            return Err(AppError::invalid(
                "Plugin operation requires a job identifier",
            ));
        }
        let control = Arc::new(Control {
            cancellation: parent.child_token(),
            committing: Mutex::new(false),
        });
        let lease = registry().acquire(job_id, control.clone())?;
        Ok(Self {
            control,
            progress,
            _lease: lease,
        })
    }

    pub fn cancellation(&self) -> &CancellationToken {
        &self.control.cancellation
    }

    pub async fn read<T>(&self, future: impl Future<Output = AppResult<T>>) -> AppResult<T> {
        self.observe(PluginOperationStage::Reading);
        let operation = tokio::select! {
            biased;
            _ = self.control.cancellation.cancelled() => {
                Err(AppError::cancelled("Plugin operation was cancelled"))
            },
            operation = future => operation,
        }?;
        self.observe(PluginOperationStage::Validating);
        Ok(operation)
    }

    pub fn commit(&self) -> AppResult<()> {
        let mut committing = self
            .control
            .committing
            .lock()
            .map_err(|error| error.to_string())?;
        if self.control.cancellation.is_cancelled() {
            return Err(AppError::cancelled("Plugin operation was cancelled"));
        }
        *committing = true;
        self.observe(PluginOperationStage::Committing);
        Ok(())
    }

    fn observe(&self, stage: PluginOperationStage) {
        (self.progress)(stage);
    }
}

impl Drop for PluginOperation {
    fn drop(&mut self) {
        self.control.cancellation.cancel();
    }
}

pub fn cancel_plugin_operation(job_id: String) -> AppResult<()> {
    let control = registry().get(&job_id)?;
    let committing = control
        .committing
        .lock()
        .map_err(|error| error.to_string())?;
    if *committing {
        return Err(AppError::new(
            AppErrorCode::PluginOperationCommitting,
            "Plugin operation is already committing",
        ));
    }
    control.cancellation.cancel();
    Ok(())
}

#[cfg(test)]
#[path = "tests/operations.rs"]
mod tests;
