use crate::foundation::job_registry::{JobAdmissionReservation, JobLease, JobRegistry};
use std::sync::LazyLock;
use tokio_util::sync::CancellationToken;

fn registry() -> &'static JobRegistry {
    static REGISTRY: LazyLock<JobRegistry> = LazyLock::new(|| JobRegistry::new("Media import"));
    &REGISTRY
}

pub(super) fn reserve_maintenance() -> Result<JobAdmissionReservation, String> {
    registry().reserve_maintenance()
}

pub(super) fn acquire(
    job_id: String,
) -> Result<(CancellationToken, JobLease<CancellationToken>), String> {
    registry().acquire_cancellable(job_id)
}
pub(super) fn cancel(job_id: &str) -> Result<(), String> {
    registry().cancel(job_id).map(|_| ())
}
