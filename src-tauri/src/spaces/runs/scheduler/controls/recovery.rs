use std::{future::Future, pin::Pin};

use sqlx::{SqliteConnection, SqlitePool};

use crate::spaces::db;

pub(crate) type OnLocalAttemptExpired =
    for<'a> fn(
        &'a mut SqliteConnection,
        &'a str,
        bool,
        i64,
    ) -> Pin<Box<dyn Future<Output = Result<(), String>> + Send + 'a>>;

pub(in crate::spaces::runs::scheduler) async fn recover_expired_leases(
    pool: &SqlitePool,
    on_local_attempt_expired: Option<OnLocalAttemptExpired>,
) -> Result<bool, String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let expired: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM spaces_run_attempts a
         JOIN spaces_run_steps s ON s.id=a.step_instance_id AND s.run_id=a.run_id
         JOIN spaces_runs r ON r.id=a.run_id AND r.execution_epoch=a.execution_epoch
         WHERE a.state IN ('claimed','executing') AND a.lease_until<$1 AND s.state='running'
         AND r.cancel_requested_at IS NULL AND r.completed_at IS NULL)",
    )
    .bind(now)
    .fetch_one(pool)
    .await
    .map_err(db::sql_error)?;
    if !expired {
        return Ok(false);
    }
    let mut tx = db::begin_write(pool).await?;
    let local_replays =
        recover_local_retry_attempts(&mut tx, now, on_local_attempt_expired).await?;
    let expired_epochs: Vec<(String, i64)> = sqlx::query_as(
        "SELECT DISTINCT a.run_id,a.execution_epoch FROM spaces_run_attempts a
         JOIN spaces_run_steps s ON s.id=a.step_instance_id AND s.run_id=a.run_id
         JOIN spaces_runs r ON r.id=a.run_id AND r.execution_epoch=a.execution_epoch
         WHERE a.state IN ('claimed','executing') AND a.lease_until < $1 AND s.state='running'
         AND r.cancel_requested_at IS NULL AND r.completed_at IS NULL",
    )
    .bind(now)
    .fetch_all(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    let changed = local_replays > 0 || !expired_epochs.is_empty();
    for (run_id, epoch) in expired_epochs {
        let step_ids: Vec<String> = sqlx::query_scalar(
            "UPDATE spaces_run_attempts SET state='outcome_unknown',finished_at=$1,
             error_code='lease_expired' WHERE run_id=$2 AND execution_epoch=$3
             AND state IN ('claimed','executing') RETURNING step_instance_id",
        )
        .bind(now)
        .bind(&run_id)
        .bind(epoch)
        .fetch_all(&mut *tx)
        .await
        .map_err(db::sql_error)?;
        let mut blocked = false;
        for step_id in step_ids {
            let step = sqlx::query(
                "UPDATE spaces_run_steps SET state='blocked',wait_reason='external_reconciliation',
                 state_version=state_version+1,updated_at=$1
                 WHERE id=$2 AND run_id=$3 AND state='running'",
            )
            .bind(now)
            .bind(step_id)
            .bind(&run_id)
            .execute(&mut *tx)
            .await
            .map_err(db::sql_error)?;
            blocked |= step.rows_affected() == 1;
        }
        if !blocked {
            return Err("run-stale: expired epoch has no running steps".into());
        }
        let run = sqlx::query(
            "UPDATE spaces_runs SET state='waiting',wait_reason='external_reconciliation',
             state_version=state_version+1,execution_epoch=execution_epoch+1,updated_at=$1
             WHERE id=$2 AND execution_epoch=$3 AND cancel_requested_at IS NULL
             AND completed_at IS NULL",
        )
        .bind(now)
        .bind(run_id)
        .bind(epoch)
        .execute(&mut *tx)
        .await
        .map_err(db::sql_error)?;
        db::require_one(
            run,
            "run-stale: expired attempt owner changed during recovery",
        )?;
    }
    tx.commit().await.map_err(db::sql_error)?;
    if changed {
        super::super::super::signals::announce();
    }
    Ok(changed)
}

async fn recover_local_retry_attempts(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    now: i64,
    on_local_attempt_expired: Option<OnLocalAttemptExpired>,
) -> Result<u64, String> {
    let epochs: Vec<(String, i64)> = sqlx::query_as(
        "SELECT DISTINCT r.id,r.execution_epoch \
         FROM spaces_runs r \
         JOIN spaces_run_attempts expired ON expired.run_id=r.id \
           AND expired.execution_epoch=r.execution_epoch \
         JOIN spaces_run_steps expired_step ON expired_step.id=expired.step_instance_id \
           AND expired_step.run_id=r.id \
         WHERE expired.state IN ('claimed','executing') AND expired.lease_until < ? \
           AND expired_step.state='running' AND r.cancel_requested_at IS NULL \
           AND r.completed_at IS NULL \
           AND expired_step.recovery_policy='local_retry' \
           AND NOT EXISTS(SELECT 1 FROM spaces_run_steps mixed WHERE mixed.run_id=r.id \
             AND mixed.recovery_policy != 'local_retry')",
    )
    .bind(now)
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let mut recovered = 0_u64;
    for (run_id, epoch) in epochs {
        let attempts: Vec<(String, String, bool)> = sqlx::query_as(
            "SELECT a.id,a.step_instance_id, \
               a.attempt_number < COALESCE(json_extract(r.budget,'$.maxAttempts'),3) AS retry \
             FROM spaces_run_attempts a \
             JOIN spaces_run_steps s ON s.id=a.step_instance_id AND s.run_id=a.run_id \
             JOIN spaces_runs r ON r.id=a.run_id AND r.execution_epoch=a.execution_epoch \
             WHERE a.run_id=? AND a.execution_epoch=? AND a.state IN ('claimed','executing') \
               AND s.state='running' AND s.recovery_policy='local_retry'",
        )
        .bind(&run_id)
        .bind(epoch)
        .fetch_all(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        if attempts.is_empty() {
            return Err("run-stale: local retry epoch has no active attempts".into());
        }
        let retry = attempts.iter().all(|attempt| attempt.2);
        for (attempt_id, step_id, _) in &attempts {
            let attempt = sqlx::query(
                "UPDATE spaces_run_attempts SET state='failed',lease_until=NULL,finished_at=?, \
                 error_code='lease_expired_local' WHERE id=? AND run_id=? AND step_instance_id=? \
                 AND execution_epoch=? AND state IN ('claimed','executing')",
            )
            .bind(now)
            .bind(attempt_id)
            .bind(&run_id)
            .bind(step_id)
            .bind(epoch)
            .execute(&mut **tx)
            .await
            .map_err(db::sql_error)?;
            db::require_one(
                attempt,
                "run-stale: local retry attempt changed during recovery",
            )?;
            if let Some(hook) = on_local_attempt_expired {
                hook(&mut *tx, attempt_id, retry, now).await?;
            }
            let next_step_state = if retry { "ready" } else { "failed" };
            let step = sqlx::query(
                "UPDATE spaces_run_steps SET state=?,state_version=state_version+1,output=NULL, \
                 wait_reason=NULL,available_at=?,updated_at=? \
                 WHERE id=? AND run_id=? AND state='running'",
            )
            .bind(next_step_state)
            .bind(now)
            .bind(now)
            .bind(step_id)
            .bind(&run_id)
            .execute(&mut **tx)
            .await
            .map_err(db::sql_error)?;
            db::require_one(step, "run-stale: local retry step changed during recovery")?;
            super::super::super::append_event(
                tx,
                &run_id,
                Some(step_id),
                Some(attempt_id),
                if retry {
                    crate::spaces::runs::RunEventKind::StepRetryScheduled
                } else {
                    crate::spaces::runs::RunEventKind::StepFailed
                },
                &serde_json::json!({"reason":"lease_expired_local","executionEpoch":epoch + 1}),
                now,
            )
            .await?;
        }
        if !retry {
            sqlx::query(
                "UPDATE spaces_run_steps SET state='blocked',state_version=state_version+1,updated_at=? \
                 WHERE run_id=? AND state IN ('pending','ready')",
            )
            .bind(now)
            .bind(&run_id)
            .execute(&mut **tx)
            .await
            .map_err(db::sql_error)?;
        }
        let next_run_state = if retry { "queued" } else { "failed" };
        let run = sqlx::query(
            "UPDATE spaces_runs SET state=?,state_version=state_version+1, \
             execution_epoch=execution_epoch+1,wait_reason=NULL,updated_at=?,completed_at=? \
             WHERE id=? AND execution_epoch=? AND cancel_requested_at IS NULL AND completed_at IS NULL",
        )
        .bind(next_run_state)
        .bind(now)
        .bind((!retry).then_some(now))
        .bind(&run_id)
        .bind(epoch)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        db::require_one(run, "run-stale: local retry Run changed during recovery")?;
        recovered = recovered
            .checked_add(
                u64::try_from(attempts.len()).map_err(|_| "Local retry recovery count overflow")?,
            )
            .ok_or("Local retry recovery count overflow")?;
    }
    Ok(recovered)
}
