use sqlx::SqlitePool;

use super::controls::OnLocalAttemptExpired;

pub(crate) async fn recover(
    pool: &SqlitePool,
    on_local_attempt_expired: Option<OnLocalAttemptExpired>,
) -> Result<bool, String> {
    super::controls::recover_expired_leases(pool, on_local_attempt_expired).await
}

pub(crate) async fn apply_requested_controls(pool: &SqlitePool) -> Result<bool, String> {
    super::controls::apply(pool).await
}

pub(crate) async fn resume_waiting_steps(pool: &SqlitePool) -> Result<(), String> {
    super::waiting::resume(pool).await
}
