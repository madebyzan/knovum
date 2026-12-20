mod grant;
mod scope;

use knovum_foundation_core::clock;
use sqlx::SqlitePool;

pub use grant::{create_grant, delete_unreferenced_application_grants, load_grant};
pub use scope::{
    external_agent_grant, local_user_grant, AuthorizationContext, Principal, PrincipalKind,
    RunScope,
};

pub async fn require_read(pool: &SqlitePool, grant_id: &str, space_id: &str) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(crate::sql_error)?;
    let grant = load_grant(&mut tx, grant_id).await?;
    grant.require_read(space_id, clock::unix_time_millis()?)
}

pub async fn require_run_control(
    pool: &SqlitePool,
    grant_id: &str,
    space_id: &str,
    run_id: &str,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(crate::sql_error)?;
    let grant = load_grant(&mut tx, grant_id).await?;
    grant.require_read(space_id, clock::unix_time_millis()?)?;
    let owner: Option<(String, Option<String>, String, String)> = sqlx::query_as(
        "SELECT scope_kind,home_space_id,principal_kind,principal_id FROM spaces_runs WHERE id=$1",
    )
    .bind(run_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(crate::sql_error)?;
    let Some((scope_kind, home_space_id, principal_kind, principal_id)) = owner else {
        return Err("run-unavailable: Run is unavailable".into());
    };
    let run_scope = RunScope::from_db(&scope_kind, home_space_id)?;
    if run_scope.require_space_id()? != space_id
        || grant.scope != run_scope
        || principal_kind != grant.principal.kind.as_str()
        || principal_id != grant.principal.id
    {
        return Err("permission-denied: Run control belongs to another principal".into());
    }
    Ok(())
}

pub async fn ensure_external_agent_grant(
    pool: &SqlitePool,
    space_id: &str,
    extra_write_space_id: Option<&str>,
    actor_id: &str,
    action_ids: Vec<String>,
) -> Result<String, String> {
    let now = clock::unix_time_millis()?;
    let target = extra_write_space_id.filter(|id| *id != space_id);
    let grant_id = match target {
        Some(target_id) => format!("ext-grant:{actor_id}:{space_id}:{target_id}"),
        None => format!("ext-grant:{actor_id}:{space_id}"),
    };
    let grant = external_agent_grant(
        grant_id.clone(),
        space_id.to_owned(),
        target.map(str::to_owned),
        actor_id.to_owned(),
        action_ids,
        now,
    );
    let mut tx = crate::begin_write(pool).await?;
    grant::upsert_grant(&mut tx, &grant, now).await?;
    tx.commit().await.map_err(crate::sql_error)?;
    Ok(grant_id)
}
