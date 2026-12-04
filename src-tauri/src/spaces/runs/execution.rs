use std::{future::Future, pin::Pin};

use serde_json::Value;
use sqlx::SqlitePool;
use tauri::AppHandle;

use super::{AttemptClaim, SchedulerHooks, StepOutcome};
use crate::foundation::app_error::AppError;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Route {
    Speech,
    VoiceCandidate,
    SourceSeparation,
    Translation,
    Action,
    Unsupported,
}

pub(crate) fn hooks() -> SchedulerHooks {
    SchedulerHooks {
        execute_step: execute_hook,
        after_attempt: after_attempt_hook,
        after_controls: after_controls_hook,
        on_local_attempt_expired: Some(on_local_attempt_expired_hook),
    }
}

fn on_local_attempt_expired_hook<'a>(
    conn: &'a mut sqlx::SqliteConnection,
    attempt_id: &'a str,
    retry: bool,
    now: i64,
) -> Pin<Box<dyn Future<Output = Result<(), String>> + Send + 'a>> {
    Box::pin(crate::spaces::speech_studio::rollback_expired_attempt(
        conn, attempt_id, retry, now,
    ))
}

fn execute_hook<'a>(
    app: &'a AppHandle,
    pool: &'a SqlitePool,
    claim: &'a AttemptClaim,
) -> Pin<Box<dyn Future<Output = Result<StepOutcome, AppError>> + Send + 'a>> {
    Box::pin(execute_step(app, pool, claim))
}

fn after_attempt_hook<'a>(
    app: &'a AppHandle,
    pool: &'a SqlitePool,
    claim: &'a AttemptClaim,
) -> Pin<Box<dyn Future<Output = Result<(), String>> + Send + 'a>> {
    Box::pin(async move {
        crate::spaces::speech_studio::voice_candidates::cleanup_terminal_snapshot(
            app,
            pool,
            &claim.run_id,
        )
        .await?;
        crate::spaces::derivation::settle_abandoned_outputs(pool).await
    })
}

fn after_controls_hook<'a>(
    app: &'a AppHandle,
    pool: &'a SqlitePool,
    controls_changed: bool,
) -> Pin<Box<dyn Future<Output = Result<(), String>> + Send + 'a>> {
    Box::pin(async move {
        if controls_changed {
            crate::spaces::speech_studio::voice_candidates::reconcile_terminal_snapshots(app, pool)
                .await?;
        }
        crate::spaces::derivation::settle_abandoned_outputs(pool).await
    })
}

async fn execute_step(
    app: &AppHandle,
    pool: &SqlitePool,
    claim: &AttemptClaim,
) -> Result<StepOutcome, AppError> {
    let route = route(&claim.node_kind, &claim.configuration);
    match route {
        Route::VoiceCandidate => claim.scope.require_application()?,
        _ => {
            claim.scope.require_space_id()?;
        }
    }
    match route {
        Route::Speech => {
            crate::spaces::speech_studio::run_execution::execute(app, pool, claim).await
        }
        Route::VoiceCandidate => {
            crate::spaces::speech_studio::voice_candidates::execute(app, pool, claim).await
        }
        Route::SourceSeparation => {
            crate::spaces::assets::source_separation::execute(app, pool, claim).await
        }
        Route::Translation => {
            crate::spaces::speech_studio::translation::execute(app, pool, claim).await
        }
        Route::Action => execute_action(app, claim).await,
        Route::Unsupported => Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::RunStepInvalid,
            format!("Unsupported execution node {}", claim.node_kind),
        )),
    }
}

async fn execute_action(app: &AppHandle, claim: &AttemptClaim) -> Result<StepOutcome, AppError> {
    let action_id = required_str(&claim.resolved_input, "actionId")?;
    let parameters = claim
        .resolved_input
        .get("parameters")
        .ok_or_else(|| AppError::action_input_invalid("parameters are required"))?;
    let inputs = claim.resolved_input.get("inputs").unwrap_or(&Value::Null);
    let output =
        crate::spaces::action_execution::execute_durable(app, action_id, claim, parameters, inputs)
            .await?;
    Ok(StepOutcome::Completed {
        output,
        selected_branch: None,
    })
}

fn route(node_kind: &str, configuration: &Value) -> Route {
    match node_kind {
        "speech_voice_candidate" => Route::VoiceCandidate,
        "speech_source_separation" => Route::SourceSeparation,
        crate::spaces::speech_studio::translation::NODE_KIND => Route::Translation,
        "speech_segment"
        | "speech_chapter_pcm"
        | "speech_loudness_measurement"
        | "speech_audiobook_encode"
        | "speech_assembly" => Route::Speech,
        "action"
            if configuration
                .as_object()
                .is_some_and(serde_json::Map::is_empty) =>
        {
            Route::Action
        }
        _ => Route::Unsupported,
    }
}

fn required_str<'a>(value: &'a Value, key: &str) -> Result<&'a str, AppError> {
    value
        .get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| AppError::action_input_invalid(format!("{key} is required")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finite_route_assigns_each_owned_step_kind() {
        assert_eq!(route("action", &serde_json::json!({})), Route::Action);
        assert_eq!(
            route("speech_voice_candidate", &serde_json::json!({})),
            Route::VoiceCandidate
        );
        assert_eq!(
            route("speech_source_separation", &serde_json::json!({})),
            Route::SourceSeparation
        );
        assert_eq!(
            route("speech_video_translation_segment", &serde_json::json!({})),
            Route::Translation
        );
        assert_eq!(route("unknown", &serde_json::json!({})), Route::Unsupported);
        assert_eq!(
            route("action", &serde_json::json!({ "unexpected": true })),
            Route::Unsupported
        );
    }
}
