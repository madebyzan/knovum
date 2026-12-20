pub(crate) use knovum_spaces_db::authorization::{
    create_grant, delete_unreferenced_application_grants, load_grant, local_user_grant,
    AuthorizationContext, Principal, PrincipalKind, RunScope,
};

pub(crate) async fn require_read(
    app: &tauri::AppHandle,
    grant_id: &str,
    space_id: &str,
) -> Result<(), String> {
    let pool = crate::spaces::db::pool(app).await?;
    knovum_spaces_db::authorization::require_read(pool, grant_id, space_id).await
}

pub(crate) async fn require_run_control(
    app: &tauri::AppHandle,
    grant_id: &str,
    space_id: &str,
    run_id: &str,
) -> Result<(), String> {
    let pool = crate::spaces::db::pool(app).await?;
    knovum_spaces_db::authorization::require_run_control(pool, grant_id, space_id, run_id).await
}

pub(crate) async fn ensure_external_agent_grant(
    app: &tauri::AppHandle,
    space_id: &str,
    extra_write_space_id: Option<&str>,
    actor_id: &str,
    action_ids: Vec<String>,
) -> Result<String, String> {
    let pool = crate::spaces::db::pool(app).await?;
    knovum_spaces_db::authorization::ensure_external_agent_grant(
        pool,
        space_id,
        extra_write_space_id,
        actor_id,
        action_ids,
    )
    .await
}
