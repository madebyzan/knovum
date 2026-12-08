use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, ErrorData as McpError};

use super::{
    support::{json_text, mcp_error},
    SpaceMcpServer,
};
use crate::spaces::ingestion::{
    capture::capture_into_space,
    contracts::{CaptureRequest, KnowledgeMatchRequest},
    knowledge_match::match_knowledge,
};

#[tool_router(router = external_router, vis = "pub(super)")]
impl SpaceMcpServer {
    #[tool(
        description = "Check authorized Knovum Spaces for duplicate URLs, semantically related notes/documents, and matching Knowledge Graph objects (Claim, Decision, Question, Evidence) before capturing or answering.",
        annotations(read_only_hint = true)
    )]
    async fn match_knowledge(
        &self,
        Parameters(args): Parameters<KnowledgeMatchRequest>,
    ) -> Result<String, McpError> {
        let policy = self.mode.external_policy().ok_or_else(|| {
            McpError::invalid_request(
                "match_knowledge is available only for external MCP clients",
                None,
            )
        })?;
        let response = match_knowledge(&self.app, policy.allowed_space_ids.as_ref(), args)
            .await
            .map_err(|error| mcp_error(error.to_string()))?;
        json_text(response)
    }

    #[tool(
        description = "Capture a webpage, text selection, note/markdown, code snippet, or image into an authorized Knovum Space (defaults to Inbox). Supports idempotencyKey and URL deduplication."
    )]
    async fn capture_content(
        &self,
        Parameters(args): Parameters<CaptureRequest>,
    ) -> Result<String, McpError> {
        let policy = self.mode.external_policy().ok_or_else(|| {
            McpError::invalid_request(
                "capture_content is available only for external MCP clients",
                None,
            )
        })?;
        if !policy.allows_capture() {
            return Err(mcp_error(
                "permission-denied: this MCP client does not have capture permission",
            ));
        }
        let outcome = capture_into_space(
            &self.app,
            &policy.actor_id(),
            policy.allowed_space_ids.as_ref(),
            args,
        )
        .await
        .map_err(|error| mcp_error(error.to_string()))?;
        json_text(outcome)
    }
}
