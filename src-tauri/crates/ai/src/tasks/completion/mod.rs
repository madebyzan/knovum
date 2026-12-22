use std::path::PathBuf;

use crate::AiRuntime;
use serde::Serialize;
use tokio_util::sync::CancellationToken;

use crate::contracts::{ExecutionSource, TaskExecutionTarget};
use crate::{
    capabilities::{chat, response_text, vision},
    contracts::{CompletionOutput, CompletionRequest, ImageAnalysisRequest, ModelExecutionTarget},
    usage::UsagePurpose,
};
use knovum_foundation::app_error::{AppError, AppResult};

pub fn parse_json_object<T: serde::de::DeserializeOwned>(
    raw: &str,
) -> Result<T, serde_json::Error> {
    response_text::parse_json_object(raw)
}

#[derive(Clone, Debug)]
pub struct TaskInput {
    pub purpose: UsagePurpose,
    pub system_prompt: String,
    pub instruction: String,
    pub text: String,
    pub max_tokens: Option<u32>,
    // Constructed only after the owning feature authorizes and prepares its actual source.
    pub image: Option<PathBuf>,
}

#[derive(Clone, Debug, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct TaskCompletionOutput {
    pub text: String,
    pub execution_source: ExecutionSource,
    pub usage: Option<crate::contracts::TokenUsage>,
}

impl From<CompletionOutput> for TaskCompletionOutput {
    fn from(value: CompletionOutput) -> Self {
        Self {
            text: value.text,
            execution_source: ExecutionSource::Model {
                provider: value.provider,
                model: value.model,
            },
            usage: value.usage,
        }
    }
}

pub trait TaskExecutor: Sync {
    fn model(
        &self,
        target: ModelExecutionTarget,
        input: TaskInput,
        cancellation: CancellationToken,
    ) -> impl std::future::Future<Output = AppResult<TaskCompletionOutput>> + Send;
    fn agent(
        &self,
        kind: knovum_external_agents::ExternalAgentKind,
        input: TaskInput,
        cancellation: CancellationToken,
    ) -> impl std::future::Future<Output = AppResult<TaskCompletionOutput>> + Send;
}

pub async fn execute(
    executor: &impl TaskExecutor,
    target: TaskExecutionTarget,
    input: TaskInput,
    cancellation: CancellationToken,
) -> AppResult<TaskCompletionOutput> {
    execute_candidates(executor, vec![target], input, cancellation).await
}

/// Executes an ordered candidate chain produced by `RouteFallbackPolicy`.
/// Only transient provider/network failures trigger failover; user cancellations and
/// client validation/capability errors fail immediately without switching targets.
pub async fn execute_candidates(
    executor: &impl TaskExecutor,
    candidates: Vec<TaskExecutionTarget>,
    input: TaskInput,
    cancellation: CancellationToken,
) -> AppResult<TaskCompletionOutput> {
    let mut last_error: Option<AppError> = None;
    let total = candidates.len();
    for (index, target) in candidates.into_iter().enumerate() {
        if cancellation.is_cancelled() {
            return Err(AppError::cancelled("AI task was cancelled"));
        }
        let outcome = match target {
            TaskExecutionTarget::Model(target) => {
                executor
                    .model(target, input.clone(), cancellation.clone())
                    .await
            }
            TaskExecutionTarget::Agent { runtime_kind } => {
                executor
                    .agent(runtime_kind, input.clone(), cancellation.clone())
                    .await
            }
        };
        match outcome {
            Ok(completion) => {
                if cancellation.is_cancelled() {
                    return Err(AppError::cancelled("AI task was cancelled"));
                }
                return Ok(completion);
            }
            Err(error) => {
                let has_next = index + 1 < total;
                if has_next && is_retryable_failover_error(&error) {
                    log::warn!(
                        "Primary AI target failed with retryable error ({:?}); trying fallback candidate {}/{}",
                        error.code,
                        index + 2,
                        total
                    );
                    last_error = Some(error);
                    continue;
                }
                return Err(error);
            }
        }
    }
    Err(last_error.unwrap_or_else(|| AppError::not_configured("No AI target candidates provided")))
}

fn is_retryable_failover_error(error: &AppError) -> bool {
    use knovum_foundation::app_error::AppErrorCode;
    matches!(
        error.code,
        AppErrorCode::ProviderRequestFailed
            | AppErrorCode::RateLimited
            | AppErrorCode::RequestTimeout
            | AppErrorCode::TransientFailure
            | AppErrorCode::AgentUnavailable
    )
}

pub struct ProductExecutor<'a>(pub &'a AiRuntime);

struct ProgressProductExecutor<'a> {
    app: &'a AiRuntime,
    on_progress: Option<knovum_external_agents::task::ProgressCallback>,
}

async fn execute_model_task(
    app: &AiRuntime,
    target: ModelExecutionTarget,
    input: TaskInput,
    cancellation: CancellationToken,
) -> AppResult<TaskCompletionOutput> {
    let output = if let Some(path) = input.image {
        vision::analyze_image(
            app,
            ImageAnalysisRequest {
                target,
                source: path,
                system_prompt: input.system_prompt,
                instruction: format!("{}\n{}", input.instruction, input.text),
                max_tokens: input.max_tokens,
            },
            &cancellation,
        )
        .await?
    } else {
        chat::complete_cancellable(
            CompletionRequest {
                target,
                purpose: input.purpose,
                system_prompt: input.system_prompt,
                instruction: input.instruction,
                text: input.text,
                max_tokens: input.max_tokens,
            },
            cancellation,
        )
        .await?
    };
    Ok(output.into())
}

async fn execute_agent_task(
    app: &AiRuntime,
    kind: knovum_external_agents::ExternalAgentKind,
    input: TaskInput,
    cancellation: CancellationToken,
    on_progress: Option<knovum_external_agents::task::ProgressCallback>,
) -> AppResult<TaskCompletionOutput> {
    let agent_input = knovum_external_agents::task::ExternalAgentTaskInput {
        system_prompt: input.system_prompt,
        instruction: input.instruction,
        text: input.text,
        image: input.image,
    };
    app.external_agent_ready().await?;
    let policy = crate::settings::external_agent_policy(app, &kind)?;
    let text = knovum_external_agents::task::complete(
        app.paths(),
        kind.clone(),
        policy,
        agent_input,
        cancellation,
        on_progress,
    )
    .await?;
    Ok(TaskCompletionOutput {
        text,
        execution_source: ExecutionSource::Agent { runtime_kind: kind },
        usage: None,
    })
}

impl TaskExecutor for ProductExecutor<'_> {
    async fn model(
        &self,
        target: ModelExecutionTarget,
        input: TaskInput,
        cancellation: CancellationToken,
    ) -> AppResult<TaskCompletionOutput> {
        execute_model_task(self.0, target, input, cancellation).await
    }

    async fn agent(
        &self,
        kind: knovum_external_agents::ExternalAgentKind,
        input: TaskInput,
        cancellation: CancellationToken,
    ) -> AppResult<TaskCompletionOutput> {
        execute_agent_task(self.0, kind, input, cancellation, None).await
    }
}

impl TaskExecutor for ProgressProductExecutor<'_> {
    async fn model(
        &self,
        target: ModelExecutionTarget,
        input: TaskInput,
        cancellation: CancellationToken,
    ) -> AppResult<TaskCompletionOutput> {
        execute_model_task(self.app, target, input, cancellation).await
    }

    async fn agent(
        &self,
        kind: knovum_external_agents::ExternalAgentKind,
        input: TaskInput,
        cancellation: CancellationToken,
    ) -> AppResult<TaskCompletionOutput> {
        execute_agent_task(
            self.app,
            kind,
            input,
            cancellation,
            self.on_progress.clone(),
        )
        .await
    }
}

pub async fn complete(
    app: &AiRuntime,
    target: TaskExecutionTarget,
    input: TaskInput,
    cancellation: CancellationToken,
) -> AppResult<TaskCompletionOutput> {
    execute(&ProductExecutor(app), target, input, cancellation).await
}

pub async fn complete_candidates(
    app: &AiRuntime,
    candidates: Vec<TaskExecutionTarget>,
    input: TaskInput,
    cancellation: CancellationToken,
) -> AppResult<TaskCompletionOutput> {
    execute_candidates(&ProductExecutor(app), candidates, input, cancellation).await
}

pub async fn complete_with_progress(
    app: &AiRuntime,
    target: TaskExecutionTarget,
    input: TaskInput,
    cancellation: CancellationToken,
    on_progress: Option<knovum_external_agents::task::ProgressCallback>,
) -> AppResult<TaskCompletionOutput> {
    execute(
        &ProgressProductExecutor { app, on_progress },
        target,
        input,
        cancellation,
    )
    .await
}

pub async fn complete_candidates_with_progress(
    app: &AiRuntime,
    candidates: Vec<TaskExecutionTarget>,
    input: TaskInput,
    cancellation: CancellationToken,
    on_progress: Option<knovum_external_agents::task::ProgressCallback>,
) -> AppResult<TaskCompletionOutput> {
    execute_candidates(
        &ProgressProductExecutor { app, on_progress },
        candidates,
        input,
        cancellation,
    )
    .await
}

#[cfg(test)]
pub mod tests;
