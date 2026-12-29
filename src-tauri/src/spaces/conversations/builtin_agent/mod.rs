mod cancellation;
mod completion;
mod driver;
pub(super) mod identity;
mod incompatible_segments;
mod lifecycle;
mod model_recovery;
mod persistence;
mod recovery;
pub(super) mod tool_execution;

use tauri::ipc::Channel;
use tauri::AppHandle;

use super::{context, tools, ConversationTaskAccepted, StartBuiltinAgentTaskRequest};
use crate::foundation::app_error::AppError;
use crate::spaces::{
    db,
    runs::{transition_run, RunState},
};

pub(super) const BUILTIN_AGENT_PROFILE_VERSION: u16 = 1;

pub(super) struct NewBuiltinAgentTask<'a> {
    pub task_id: &'a str,
    pub run_id: &'a str,
    pub conversation_id: &'a str,
    pub branch_id: &'a str,
    pub grant_id: &'a str,
    pub model_binding: &'a knovum_ai::contracts::ModelTargetSelection,
    pub catalog_digest: &'a str,
    pub session: &'a crate::spaces::conversations::execution::session::Session,
}

pub async fn start(
    app: AppHandle,
    request: StartBuiltinAgentTaskRequest,
    updates: Channel<super::ConversationTaskUpdate>,
) -> Result<ConversationTaskAccepted, AppError> {
    identity::validate(&request)?;
    let pool = db::pool(&app).await?;
    let context = context::resolve(
        &app,
        pool,
        &request.space_id,
        &request.attachments,
        context::ContextTarget::Model,
    )
    .await?;
    let capability = if context.requires_vision() {
        knovum_ai::contracts::ExecutionCapability::VisionUnderstanding
    } else {
        knovum_ai::contracts::ExecutionCapability::TextGeneration
    };
    let target = knovum_ai::settings::resolve_builtin_agent(
        &crate::ai::runtime(&app),
        request.target.clone(),
        capability,
    )?;
    let profile = knovum_ai::models::profile::resolve(target.provider(), &target.model);
    let mut catalog = tools::project()?;
    let local_tools = catalog
        .tools
        .iter()
        .map(|tool| tool.name.clone())
        .collect::<Vec<_>>();
    let extensions = knovum_extensions::snapshots::prepare(
        &crate::extensions::runtime(&app),
        &request.extensions,
        &local_tools,
        None,
    )
    .await?;
    let snapshot_id = extensions.id.clone();
    let started = async {
        catalog.extend(&extensions)?;
        let ids = crate::spaces::conversations::contracts::TaskIds::new(&request);
        let now = crate::foundation::clock::unix_time_millis()?;
        let grant = identity::grant(&request, &ids, now);
        let messages = vec![
            context
                .initial_message(
                    ids.input_id(),
                    &request.prompt,
                    None,
                    target.allows_public_media_upload(),
                )
                .await?,
        ];
        let (session, messages) = persistence::persist_task(
            pool,
            persistence::NewBuiltinAgentTaskState {
                request: &request,
                ids: &ids,
                grant: &grant,
                catalog: &catalog,
                extensions: &extensions,
                context_manifest: &context.manifest,
                space_context: &context.space,
                message_attachments: &context.message_attachments,
                target: &target,
                profile: &profile,
                messages: &messages,
                now,
            },
        )
        .await?;
        let launch_state = async {
            transition_run(pool, &ids.run_id, 0, RunState::Running, None).await?;
            cancellation::register(&ids.run_id)
        }
        .await;
        let cancellation = match launch_state {
            Ok(cancellation) => cancellation,
            Err(error) => {
                completion::fail(pool, &ids.run_id, &error).await?;
                return Err(error);
            }
        };
        let accepted = ConversationTaskAccepted {
            task_id: ids.task_id.clone(),
            run_id: ids.run_id.clone(),
            conversation_id: ids.conversation_id.clone(),
            branch_id: ids.branch_id.clone(),
        };
        lifecycle::launch(
            crate::spaces::conversations::execution::gateway::Gateway {
                app: app.clone(),
                pool: pool.clone(),
                target,
                profile,
                request,
                ids,
                catalog,
                extensions,
                session,
                updates: Some(updates),
                invoke_tool: |gateway, request| Box::pin(tool_execution::invoke(gateway, request)),
                last_message: std::sync::Mutex::new(None),
                thinking: std::sync::Mutex::new(None),
            },
            messages,
            None,
            cancellation,
        );
        Ok(accepted)
    }
    .await;
    if started.is_err() {
        knovum_extensions::reclamation::release(&crate::extensions::runtime(&app), &snapshot_id)
            .await?;
    }
    started.map_err(AppError::from)
}

pub(super) fn cancel(run_id: &str) -> Result<(), String> {
    cancellation::cancel(run_id)
}

pub(super) async fn wait_idle(run_id: &str) -> Result<(), String> {
    cancellation::wait_idle(run_id).await
}

pub(super) fn recover(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        if let Err(error) = recovery::recover_all(app).await {
            log::error!("Builtin Agent recovery failed: {error}");
        }
    });
}

pub(crate) async fn resume(app: AppHandle, run_id: &str) -> Result<(), String> {
    cancellation::wait_idle(run_id).await?;
    recovery::recover_one(app, run_id, true, None).await
}

pub(crate) async fn retry_model(
    app: AppHandle,
    run_id: &str,
    expected_version: i64,
) -> Result<(), String> {
    recovery::recover_one(app, run_id, false, Some(expected_version)).await
}

#[cfg(test)]
mod tests;
