use crate::{
    agent_runtime::protocol::control::AgentExecutionIdentity,
    spaces::conversations::tools::ToolCatalog,
};

pub(super) const MAX_RECORDED_THINKING_BYTES: usize = 64 * 1024;

#[derive(Default)]
pub(in crate::spaces::conversations) struct PendingThinking {
    pub(super) text: String,
    pub(super) started_at: i64,
    pub(super) ended_at: Option<i64>,
}

impl PendingThinking {
    pub(super) fn append_bounded(&mut self, chunk: &str, max_bytes: usize) {
        let remaining = max_bytes.saturating_sub(self.text.len());
        if remaining == 0 {
            return;
        }
        if chunk.len() <= remaining {
            self.text.push_str(chunk);
            return;
        }
        let mut end = remaining;
        while end > 0 && !chunk.is_char_boundary(end) {
            end -= 1;
        }
        self.text.push_str(&chunk[..end]);
    }
}

pub(in crate::spaces::conversations) struct RecordedThinking {
    pub(in crate::spaces::conversations) text: String,
    pub(in crate::spaces::conversations) duration_ms: i64,
}

pub(in crate::spaces::conversations) fn tool_key(
    identity: &AgentExecutionIdentity,
    namespace: &str,
    message_id: &str,
    call_id: &str,
    name: &str,
) -> String {
    use sha2::{Digest, Sha256};
    // Action wire names include their version; process/epoch/attempt identities
    // deliberately do not participate in the durable operation identity.
    let bytes = serde_json::to_vec(&(
        identity.execution_revision.as_str(),
        namespace,
        message_id,
        call_id,
        name,
    ))
    .expect("owned tool identity serializes");
    format!("builtin-agent:{}", hex::encode(Sha256::digest(bytes)))
}

pub(in crate::spaces::conversations) fn require_tool(
    catalog: &ToolCatalog,
    name: &str,
    namespace: &str,
) -> Result<(), String> {
    let research = namespace.contains('|');
    if let Some(definition) = catalog.binding_by_wire_name.get(name) {
        if research && !definition.read_only {
            return Err("builtin-agent-research-write-denied".into());
        }
        return Ok(());
    }
    let allowed = match name {
        "ls" | "read_file" | "glob" | "grep" | "compact_conversation" => true,
        "write_file" | "edit_file" | "delete" | "write_todos" | "task" => !research,
        _ => false,
    };
    if allowed {
        Ok(())
    } else {
        Err("builtin-agent-tool-not-allowed".into())
    }
}
