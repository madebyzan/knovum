use std::{fs, path::Path, sync::LazyLock};

use tokio_util::sync::CancellationToken;

use crate::{
    foundation::app_error::AppError,
    foundation::job_registry::{JobAdmissionReservation, JobLease, JobRegistry},
};

const CANCELLED: &str = "Space package transfer cancelled";

fn jobs() -> &'static JobRegistry {
    static JOBS: LazyLock<JobRegistry> =
        LazyLock::new(|| JobRegistry::new("Space package transfer"));
    &JOBS
}

pub(crate) fn reserve_maintenance() -> Result<JobAdmissionReservation, String> {
    jobs().reserve_maintenance()
}

pub(super) fn begin(
    operation_id: &str,
) -> Result<(CancellationToken, JobLease<CancellationToken>), AppError> {
    validate_operation_id(operation_id)?;
    jobs()
        .acquire_cancellable(operation_id)
        .map_err(AppError::from)
}

pub(super) fn cancel(operation_id: &str) -> Result<(), AppError> {
    validate_operation_id(operation_id)?;
    jobs()
        .cancel(operation_id)
        .map(|_| ())
        .map_err(AppError::from)
}

fn validate_operation_id(operation_id: &str) -> Result<(), AppError> {
    if operation_id.len() != 36 {
        return Err(AppError::invalid(
            "Space package operation ID must be a 36-character UUID",
        ));
    }
    let parsed = uuid::Uuid::parse_str(operation_id)
        .map_err(|_| AppError::invalid("Space package operation ID must be a UUID"))?;
    if parsed.to_string() != operation_id {
        return Err(AppError::invalid(
            "Space package operation ID must use canonical lowercase UUID form",
        ));
    }
    Ok(())
}

pub(super) fn check(token: &CancellationToken) -> Result<(), AppError> {
    if token.is_cancelled() {
        Err(AppError::cancelled(CANCELLED))
    } else {
        Ok(())
    }
}

pub(super) fn with_cleanup_error(
    mut primary: AppError,
    context: &str,
    cleanup: impl std::fmt::Display,
) -> AppError {
    primary.message = format!("{}; {context}: {cleanup}", primary.message);
    primary
}

pub(super) fn remove_staging_namespace(path: &Path) -> Result<(), String> {
    validate_staging_namespace(path)?;
    fs::remove_dir_all(path).map_err(|error| error.to_string())
}

pub(super) fn validate_staging_namespace(path: &Path) -> Result<(), String> {
    let id = path
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(|name| name.strip_prefix("package-import-"))
        .ok_or("Package import namespace is invalid")?;
    let parsed = uuid::Uuid::parse_str(id).map_err(|_| "Package import namespace is invalid")?;
    if parsed.to_string() != id {
        return Err("Package import namespace UUID is not canonical".into());
    }
    let metadata = fs::symlink_metadata(path).map_err(|error| error.to_string())?;
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("Package import namespace must be a real directory".into());
    }
    Ok(())
}

#[cfg(test)]
#[path = "tests/control.rs"]
pub(crate) mod tests;
