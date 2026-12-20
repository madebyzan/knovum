use serde::{Deserialize, Serialize};
use ts_rs::TS;

use knovum_ai::{contracts::ModelTargetSelection, contracts::TaskTargetSelection};

#[derive(Clone, Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(optional_fields = nullable)]
#[ts(export_to = "spaces/")]
pub struct SubmitConversationTaskRequest {
    pub space_id: String,
    pub conversation_id: Option<String>,
    pub branch_id: Option<String>,
    pub prompt: String,
    pub target: TaskTargetSelection,
    #[serde(default)]
    pub attachments: Vec<ConversationAttachment>,
    pub extensions: knovum_extensions::contracts::AgentExtensionSelection,
}

#[derive(Clone, Debug)]
pub struct StartBuiltinAgentTaskRequest {
    pub space_id: String,
    pub conversation_id: Option<String>,
    pub branch_id: Option<String>,
    pub prompt: String,
    pub target: ModelTargetSelection,
    pub max_turns: u16,
    pub max_tool_calls: u16,
    pub max_duration_seconds: u32,
    pub attachments: Vec<ConversationAttachment>,
    pub extensions: knovum_extensions::contracts::AgentExtensionSelection,
}

impl SubmitConversationTaskRequest {
    pub fn into_model(self, target: ModelTargetSelection) -> StartBuiltinAgentTaskRequest {
        StartBuiltinAgentTaskRequest {
            space_id: self.space_id,
            conversation_id: self.conversation_id,
            branch_id: self.branch_id,
            prompt: self.prompt,
            target,
            max_turns: 12,
            max_tool_calls: 32,
            max_duration_seconds: 900,
            attachments: self.attachments,
            extensions: self.extensions,
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[ts(export_to = "spaces/")]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ConversationAttachment {
    Node {
        node_id: String,
        source_revision: String,
        role: String,
        #[ts(type = "unknown", optional)]
        locator: Option<serde_json::Value>,
    },
    File {
        path: String,
        source_revision: String,
    },
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct ConversationDraft {
    pub space_id: String,
    pub conversation_id: String,
    pub prompt: String,
    pub attachments: Vec<ConversationAttachment>,
    pub extensions: knovum_extensions::contracts::AgentExtensionSelection,
    pub reacquire_file_names: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct SaveConversationDraftRequest {
    pub space_id: String,
    pub conversation_id: String,
    pub prompt: String,
    pub attachments: Vec<ConversationAttachment>,
    pub extensions: knovum_extensions::contracts::AgentExtensionSelection,
    pub reacquire_file_names: Vec<String>,
}

#[derive(Clone, Debug, Serialize, TS)]
#[ts(export_to = "spaces/ConversationTaskAccepted.ts")]
#[serde(rename_all = "camelCase")]
pub struct ConversationTaskAccepted {
    pub task_id: String,
    pub run_id: String,
    pub conversation_id: String,
    pub branch_id: String,
}

#[derive(Clone, Debug, Serialize, TS)]
#[ts(export_to = "spaces/ConversationTaskUpdate.ts")]
#[serde(
    tag = "type",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum ConversationTaskUpdate {
    ThinkingDelta {
        task_id: String,
        text: String,
    },
    ContentDelta {
        task_id: String,
        text: String,
    },
    // The text so far ends a block: the Agent began another message.
    ContentBoundary,
    // The Agent called a tool at this point of its answer. What the call is and how it went is
    // read from the Run ledger under this id; the stream only says where it happened, so the
    // answer in flight reads in the order the ledger keeps.
    ToolStarted {
        tool_call_id: String,
    },
    Finished {
        state: ConversationTaskFinishedState,
        error: Option<String>,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum ConversationTaskFinishedState {
    Waiting,
    Succeeded,
    CompletedWithErrors,
    Failed,
    SettlementFailed,
    Cancelled,
    Paused,
}

#[derive(Clone, Debug, Serialize, TS)]
#[ts(export_to = "spaces/Conversation.ts")]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub space_id: String,
    pub branch_id: Option<String>,
    pub title: String,
    pub updated_at: i64,
}

#[derive(Clone)]
pub(in crate::spaces::conversations) struct TaskIds {
    pub task_id: String,
    pub run_id: String,
    pub conversation_id: String,
    pub branch_id: String,
    pub grant_id: String,
}

impl TaskIds {
    pub(in crate::spaces::conversations) fn input_id(&self) -> String {
        format!("input:{}", self.task_id)
    }

    pub fn new(request: &StartBuiltinAgentTaskRequest) -> Self {
        Self {
            task_id: uuid::Uuid::new_v4().to_string(),
            run_id: uuid::Uuid::new_v4().to_string(),
            conversation_id: request
                .conversation_id
                .clone()
                .unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
            branch_id: request
                .branch_id
                .clone()
                .unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
            grant_id: uuid::Uuid::new_v4().to_string(),
        }
    }
}

#[cfg(test)]
#[path = "tests/contract.rs"]
mod tests;
