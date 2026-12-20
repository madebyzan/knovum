use std::sync::LazyLock;

use tokio_util::sync::CancellationToken;

use knovum_foundation_core::job_registry::{JobLease, JobRegistry};

fn jobs() -> &'static JobRegistry {
    static JOBS: LazyLock<JobRegistry> = LazyLock::new(|| JobRegistry::new("Speech"));
    &JOBS
}

pub fn acquire(job_id: &str) -> Result<(CancellationToken, JobLease<CancellationToken>), String> {
    uuid::Uuid::parse_str(job_id).map_err(|_| "Speech job identity is invalid")?;
    jobs().acquire_cancellable(job_id)
}

pub fn cancel(job_id: &str) -> Result<bool, String> {
    uuid::Uuid::parse_str(job_id).map_err(|_| "Speech job identity is invalid")?;
    jobs().cancel(job_id)
}
