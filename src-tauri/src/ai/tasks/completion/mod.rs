use std::path::PathBuf;

use serde::Serialize;
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use crate::ai::contracts::{ExecutionSource, TaskExecutionTarget};
use crate::ai::{
    capabilities::{chat, response_text, vision},
    contracts::{CompletionOutput, CompletionRequest, ImageAnalysisRequest, ModelExecutionTarget},
    usage::UsagePurpose,
};
use crate::foundation::app_error::{AppError, AppResult};

pub(crate) fn parse_json_object<T: serde::de::DeserializeOwned>(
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
    pub usage: Option<crate::ai::contracts::TokenUsage>,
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

pub(crate) trait TaskExecutor: Sync {
    fn model(
        &self,
        target: ModelExecutionTarget,
        input: TaskInput,
        cancellation: CancellationToken,
    ) -> impl std::future::Future<Output = AppResult<TaskCompletionOutput>> + Send;
    fn agent(
        &self,
        kind: crate::external_agents::ExternalAgentKind,
        input: TaskInput,
        cancellation: CancellationToken,
    ) -> impl std::future::Future<Output = AppResult<TaskCompletionOutput>> + Send;
}

pub(crate) async fn execute(
    executor: &impl TaskExecutor,
    target: TaskExecutionTarget,
    input: TaskInput,
    cancellation: CancellationToken,
) -> AppResult<TaskCompletionOutput> {
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("AI task was cancelled"));
    }
    let completion = match target {
        TaskExecutionTarget::Model(target) => {
            executor.model(target, input, cancellation.clone()).await
        }
        TaskExecutionTarget::Agent { runtime_kind } => {
            executor
                .agent(runtime_kind, input, cancellation.clone())
                .await
        }
    }?;
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("AI task was cancelled"));
    }
    Ok(completion)
}

pub(crate) struct ProductExecutor<'a>(pub &'a AppHandle);

struct ProgressProductExecutor<'a> {
    app: &'a AppHandle,
    on_progress: Option<crate::external_agents::task::ProgressCallback>,
}

async fn execute_model_task(
    app: &AppHandle,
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
    app: &AppHandle,
    kind: crate::external_agents::ExternalAgentKind,
    input: TaskInput,
    cancellation: CancellationToken,
    on_progress: Option<crate::external_agents::task::ProgressCallback>,
) -> AppResult<TaskCompletionOutput> {
    let agent_input = crate::external_agents::task::ExternalAgentTaskInput {
        system_prompt: input.system_prompt,
        instruction: input.instruction,
        text: input.text,
        image: input.image,
    };
    let text =
        crate::external_agents::task::complete(app, kind, agent_input, cancellation, on_progress)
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
        kind: crate::external_agents::ExternalAgentKind,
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
        kind: crate::external_agents::ExternalAgentKind,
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
    app: &AppHandle,
    target: TaskExecutionTarget,
    input: TaskInput,
    cancellation: CancellationToken,
) -> AppResult<TaskCompletionOutput> {
    execute(&ProductExecutor(app), target, input, cancellation).await
}

pub(crate) async fn complete_with_progress(
    app: &AppHandle,
    target: TaskExecutionTarget,
    input: TaskInput,
    cancellation: CancellationToken,
    on_progress: Option<crate::external_agents::task::ProgressCallback>,
) -> AppResult<TaskCompletionOutput> {
    execute(
        &ProgressProductExecutor { app, on_progress },
        target,
        input,
        cancellation,
    )
    .await
}

#[cfg(test)]
pub(crate) mod tests;
