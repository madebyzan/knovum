use std::sync::LazyLock;

use tokio_util::sync::CancellationToken;

use knovum_foundation_core::job_registry::{JobLease, JobRegistry};

fn registry() -> &'static JobRegistry {
    static REGISTRY: LazyLock<JobRegistry> = LazyLock::new(|| JobRegistry::new("AI execution"));
    &REGISTRY
}

pub fn acquire(
    execution_id: impl Into<String>,
) -> Result<(CancellationToken, JobLease<CancellationToken>), String> {
    registry().acquire_cancellable(execution_id)
}

pub fn cancel(execution_id: &str) -> Result<(), String> {
    registry().cancel(execution_id).map(|_| ())
}
