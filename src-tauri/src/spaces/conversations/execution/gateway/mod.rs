mod thinking;

use std::sync::{Mutex, PoisonError};

use futures::future::BoxFuture;
use serde::de::DeserializeOwned;
use serde_json::Value;
use sqlx::SqlitePool;
use tauri::ipc::Channel;

use thinking::MAX_RECORDED_THINKING_BYTES;
pub(in crate::spaces::conversations) use thinking::{
    require_tool, tool_key, PendingThinking, RecordedThinking,
};

use super::{ledger, projection, session::Session};
use crate::{
    agent_runtime::{
        process::Host,
        protocol::{
            control::AgentExecutionIdentity,
            messages::{AgentContentDelta, AgentProjection},
            models::{AgentModelAdmission, AgentModelCompletion, AgentModelFailure},
            tools::{AgentToolAdmission, AgentToolInvocation},
        },
    },
    spaces::{
        conversations::{
            contracts::TaskIds, tools::ToolCatalog, ConversationTaskUpdate,
            StartBuiltinAgentTaskRequest,
        },
        db,
    },
};
use knovum_ai::contracts::ModelExecutionTarget;

pub(in crate::spaces::conversations) struct Gateway {
    pub(in crate::spaces::conversations) app: tauri::AppHandle,
    pub(in crate::spaces::conversations) pool: SqlitePool,
    pub(in crate::spaces::conversations) target: ModelExecutionTarget,
    pub(in crate::spaces::conversations) profile: knovum_ai::models::profile::ModelProfile,
    pub(in crate::spaces::conversations) request: StartBuiltinAgentTaskRequest,
    pub(in crate::spaces::conversations) ids: TaskIds,
    pub(in crate::spaces::conversations) catalog: ToolCatalog,
    pub(in crate::spaces::conversations) extensions:
        knovum_extensions::contracts::AgentExtensionSnapshot,
    pub(in crate::spaces::conversations) session: Session,
    pub(in crate::spaces::conversations) updates: Option<Channel<ConversationTaskUpdate>>,
    pub(in crate::spaces::conversations) invoke_tool:
        for<'a> fn(&'a Gateway, AgentToolInvocation) -> BoxFuture<'a, Result<Value, String>>,
    pub(in crate::spaces::conversations) last_message: Mutex<Option<String>>,
    pub(in crate::spaces::conversations) thinking: Mutex<Option<PendingThinking>>,
}

impl Host for Gateway {
    fn dispatch(&self, method: String, params: Value) -> BoxFuture<'_, Result<Value, String>> {
        Box::pin(async move {
            match method.as_str() {
                "agentRuntime.requireRecovery" => {
                    let identity: AgentExecutionIdentity = decode(params)?;
                    self.require_identity(&identity).await?;
                    ledger::require_reconciled(&self.pool, &self.ids.task_id).await?;
                    Ok(Value::Null)
                }
                "agentRuntime.admitModel" => {
                    let request: AgentModelAdmission = decode(params)?;
                    self.require_identity(&request.identity).await?;
                    ledger::admit(&self.pool, &self.ids.task_id, request).await
                }
                "agentRuntime.completeModel" => {
                    let request: AgentModelCompletion = decode(params)?;
                    self.require_process_identity(&request.identity)?;
                    ledger::complete(&self.pool, &self.ids.task_id, request).await
                }
                "agentRuntime.failModel" => {
                    let request: AgentModelFailure = decode(params)?;
                    self.require_process_identity(&request.identity)?;
                    ledger::fail(&self.pool, &self.ids.task_id, request).await
                }
                "agentRuntime.admitTool" => self.admit_tool(decode(params)?).await,
                "agentRuntime.invokeTool" => {
                    let request: AgentToolInvocation = decode(params)?;
                    self.require_identity(&request.identity).await?;
                    self.flush_thinking().await?;
                    self.announce_tool(&request.tool_call_id);
                    (self.invoke_tool)(self, request).await
                }
                "agentRuntime.commitProjection" => {
                    let request: AgentProjection = decode(params)?;
                    self.require_identity(&self.session.identity(&self.ids.run_id))
                        .await?;
                    let thinking = self.take_recorded_thinking()?;
                    projection::commit(&self.pool, &self.ids, request, thinking).await
                }
                _ => Err("builtin-agent-host-method-not-found".into()),
            }
        })
    }

    fn notify(&self, method: &str, params: Value) -> Result<(), String> {
        match method {
            "agentRuntime.contentDelta" => self.delta(decode(params)?),
            "agentRuntime.reasoningDelta" => self.reasoning_delta(decode(params)?),
            _ => Err("builtin-agent-host-method-not-found".into()),
        }
    }
}

impl Gateway {
    pub(in crate::spaces::conversations) async fn require_identity(
        &self,
        identity: &AgentExecutionIdentity,
    ) -> Result<(), String> {
        self.require_process_identity(identity)?;
        let epoch: i64 = sqlx::query_scalar("SELECT control_epoch FROM spaces_builtin_agent_tasks WHERE id=$1 AND run_id=$2 AND segment_id=$3")
            .bind(&self.ids.task_id).bind(&identity.run_id).bind(&identity.thread_id).fetch_one(&self.pool).await.map_err(db::sql_error)?;
        if u64::try_from(epoch).map_err(|_| "builtin-agent-control-epoch-invalid")?
            != identity.control_epoch
        {
            return Err("builtin-agent-execution-superseded".into());
        }
        Ok(())
    }

    fn require_process_identity(&self, identity: &AgentExecutionIdentity) -> Result<(), String> {
        let expected = self.session.identity(&self.ids.run_id);
        if identity.run_id != expected.run_id
            || identity.thread_id != expected.thread_id
            || identity.execution_revision != expected.execution_revision
            || identity.control_epoch != expected.control_epoch
        {
            return Err("builtin-agent-execution-identity-mismatch".into());
        }
        Ok(())
    }

    async fn admit_tool(&self, request: AgentToolAdmission) -> Result<Value, String> {
        self.require_identity(&request.identity).await?;
        knovum_extensions::snapshots::require_current(
            &crate::extensions::runtime(&self.app),
            &self.extensions,
        )
        .await?;
        require_tool(&self.catalog, &request.name, &request.graph_namespace)?;
        if request.sibling_tools.iter().any(|name| name == "task")
            && self
                .catalog
                .binding_by_wire_name
                .get(&request.name)
                .is_some_and(|definition| !definition.read_only)
        {
            return Err("builtin-agent-research-write-conflict: complete research before publishing business changes".into());
        }
        let key = tool_key(
            &request.identity,
            &request.graph_namespace,
            &request.message_id,
            &request.tool_call_id,
            &request.name,
        );
        ledger::admit_tool(
            &self.pool,
            &self.ids.task_id,
            &self.ids.run_id,
            &key,
            &request.name,
        )
        .await
    }

    /// Marks where in the streamed answer a tool was called. The words that led to the call were
    /// streamed before the Agent asked for it, and the words that follow belong to its next step,
    /// which begins only once the call has returned — after this mark, which precedes the call.
    /// Calls made together may be marked in any order; the screen orders a group by the ledger.
    fn announce_tool(&self, tool_call_id: &str) {
        if let Some(channel) = &self.updates {
            let _ = channel.send(ConversationTaskUpdate::ToolStarted {
                tool_call_id: tool_call_id.to_owned(),
            });
        }
    }

    /// Shows a chunk of the answer as it arrives. Only the process identity is checked: the
    /// chunk is not durable — the projection that stores the answer checks the control epoch
    /// against the database before it writes — and a database read here would cost the
    /// stream its order.
    fn delta(&self, request: AgentContentDelta) -> Result<(), String> {
        self.require_process_identity(&request.identity)?;
        {
            let mut pending = self.thinking.lock().unwrap_or_else(PoisonError::into_inner);
            if let Some(thinking) = pending.as_mut() {
                if thinking.ended_at.is_none() {
                    thinking.ended_at = crate::foundation::clock::unix_time_millis().ok();
                }
            }
        }
        let mut last = self
            .last_message
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if let Some(channel) = &self.updates {
            if last.as_ref().is_some_and(|id| id != &request.message_id) {
                let _ = channel.send(ConversationTaskUpdate::ContentBoundary);
            }
            let _ = channel.send(ConversationTaskUpdate::ContentDelta {
                task_id: self.ids.task_id.clone(),
                text: request.text,
            });
        }
        *last = Some(request.message_id);
        Ok(())
    }

    fn reasoning_delta(&self, request: AgentContentDelta) -> Result<(), String> {
        self.require_process_identity(&request.identity)?;
        if request.text.is_empty() {
            return Ok(());
        }
        {
            let mut pending = self.thinking.lock().unwrap_or_else(PoisonError::into_inner);
            let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
            let slot = pending.get_or_insert_with(|| PendingThinking {
                text: String::new(),
                started_at: now,
                ended_at: None,
            });
            slot.ended_at = None;
            slot.append_bounded(&request.text, MAX_RECORDED_THINKING_BYTES);
        }
        if let Some(channel) = &self.updates {
            let _ = channel.send(ConversationTaskUpdate::ThinkingDelta {
                task_id: self.ids.task_id.clone(),
                text: request.text,
            });
        }
        Ok(())
    }

    pub(in crate::spaces::conversations) fn take_recorded_thinking(
        &self,
    ) -> Result<Option<RecordedThinking>, String> {
        let Some(thinking) = self
            .thinking
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .take()
        else {
            return Ok(None);
        };
        if thinking.text.trim().is_empty() {
            return Ok(None);
        }
        let now = crate::foundation::clock::unix_time_millis()?;
        let ended = thinking.ended_at.unwrap_or(now);
        Ok(Some(RecordedThinking {
            text: thinking.text,
            duration_ms: ended.saturating_sub(thinking.started_at).max(0),
        }))
    }

    async fn flush_thinking(&self) -> Result<(), String> {
        let Some(recorded) = self.take_recorded_thinking()? else {
            return Ok(());
        };
        let now = crate::foundation::clock::unix_time_millis()?;
        let mut tx = db::begin_write(&self.pool).await?;
        crate::spaces::runs::append_event(
            &mut tx,
            &self.ids.run_id,
            None,
            None,
            crate::spaces::runs::RunEventKind::AgentThinking,
            &serde_json::json!({ "text": recorded.text, "durationMs": recorded.duration_ms }),
            now,
        )
        .await?;
        tx.commit().await.map_err(db::sql_error)?;
        Ok(())
    }
}

fn decode<T: DeserializeOwned>(value: Value) -> Result<T, String> {
    serde_json::from_value(value).map_err(|_| "builtin-agent-invalid-host-parameters".into())
}
