use std::sync::LazyLock;

use tokio_util::sync::CancellationToken;

use crate::foundation::job_registry::{JobLease, JobRegistry};

fn registry() -> &'static JobRegistry {
    static REGISTRY: LazyLock<JobRegistry> =
        LazyLock::new(|| JobRegistry::new("Video edit preparation"));
    &REGISTRY
}

pub fn acquire(job_id: String) -> Result<(CancellationToken, JobLease<CancellationToken>), String> {
    registry().acquire_cancellable(job_id)
}

pub fn cancel(job_id: &str) -> Result<(), String> {
    registry().cancel(job_id).map(|_| ())
}
