use std::sync::Arc;

use serde::Serialize;
use tokio_util::sync::CancellationToken;

use super::completion::{self, TaskCompletionOutput, TaskInput};
use crate::{
    channel::{send_channel_event, EventSink},
    contracts::{CompletionRequest, CompletionStreamEvent, ExecutionSource, TaskExecutionTarget},
    AiRuntime,
};
use knovum_foundation::app_error::AppResult;

#[derive(Debug, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(
    tag = "event",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum TaskStreamEvent {
    Started {
        execution_source: ExecutionSource,
    },
    ThinkingDelta {
        text: String,
    },
    Delta {
        text: String,
    },
    Usage {
        prompt_tokens: u32,
        completion_tokens: u32,
        total_tokens: u32,
    },
}

impl From<CompletionStreamEvent> for TaskStreamEvent {
    fn from(event: CompletionStreamEvent) -> Self {
        match event {
            CompletionStreamEvent::Started { provider, model } => Self::Started {
                execution_source: ExecutionSource::Model { provider, model },
            },
            CompletionStreamEvent::ThinkingDelta { text } => Self::ThinkingDelta { text },
            CompletionStreamEvent::Delta { text } => Self::Delta { text },
            CompletionStreamEvent::Usage {
                prompt_tokens,
                completion_tokens,
                total_tokens,
            } => Self::Usage {
                prompt_tokens,
                completion_tokens,
                total_tokens,
            },
        }
    }
}

pub async fn complete(
    app: &AiRuntime,
    target: TaskExecutionTarget,
    input: TaskInput,
    events: EventSink<TaskStreamEvent>,
    cancellation: CancellationToken,
) -> AppResult<TaskCompletionOutput> {
    match target {
        TaskExecutionTarget::Model(target) => {
            if input.image.is_some() {
                send_channel_event(
                    &events,
                    TaskStreamEvent::Started {
                        execution_source: ExecutionSource::Model {
                            provider: target.provider.clone(),
                            model: target.model.clone(),
                        },
                    },
                )?;
                let output = completion::complete(
                    app,
                    TaskExecutionTarget::Model(target),
                    input,
                    cancellation,
                )
                .await?;
                send_channel_event(
                    &events,
                    TaskStreamEvent::Delta {
                        text: output.text.clone(),
                    },
                )?;
                if let Some(usage) = &output.usage {
                    send_channel_event(
                        &events,
                        TaskStreamEvent::Usage {
                            prompt_tokens: usage.prompt_tokens,
                            completion_tokens: usage.completion_tokens,
                            total_tokens: usage.total_tokens,
                        },
                    )?;
                }
                return Ok(output);
            }
            let mapped: EventSink<CompletionStreamEvent> =
                Arc::new(move |event| events(TaskStreamEvent::from(event)));
            crate::capabilities::chat::complete_stream(
                CompletionRequest {
                    target,
                    purpose: input.purpose,
                    system_prompt: input.system_prompt,
                    instruction: input.instruction,
                    text: input.text,
                    max_tokens: input.max_tokens,
                },
                mapped,
                cancellation,
            )
            .await
            .map(Into::into)
        }
        TaskExecutionTarget::Agent { runtime_kind } => {
            send_channel_event(
                &events,
                TaskStreamEvent::Started {
                    execution_source: ExecutionSource::Agent {
                        runtime_kind: runtime_kind.clone(),
                    },
                },
            )?;
            if input.image.is_none() {
                let delta_events = events.clone();
                let thinking_events = events.clone();
                app.external_agent_ready().await?;
                let policy = crate::settings::external_agent_policy(app, &runtime_kind)?;
                let text = knovum_external_agents::task::complete_stream(
                    app.shared_paths(),
                    runtime_kind.clone(),
                    policy,
                    knovum_external_agents::task::ExternalAgentTaskInput {
                        system_prompt: input.system_prompt,
                        instruction: input.instruction,
                        text: input.text,
                        image: input.image,
                    },
                    Arc::new(move |chunk| {
                        send_channel_event(&delta_events, TaskStreamEvent::Delta { text: chunk })
                    }),
                    Arc::new(move |status| {
                        send_channel_event(
                            &thinking_events,
                            TaskStreamEvent::ThinkingDelta { text: status },
                        )
                    }),
                    cancellation,
                )
                .await?;
                return Ok(TaskCompletionOutput {
                    text,
                    execution_source: ExecutionSource::Agent { runtime_kind },
                    usage: None,
                });
            }
            let output = completion::complete(
                app,
                TaskExecutionTarget::Agent { runtime_kind },
                input,
                cancellation,
            )
            .await?;
            send_channel_event(
                &events,
                TaskStreamEvent::Delta {
                    text: output.text.clone(),
                },
            )?;
            Ok(output)
        }
    }
}
