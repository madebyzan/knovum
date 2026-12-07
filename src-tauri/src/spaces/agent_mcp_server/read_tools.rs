use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, ErrorData as McpError};

use super::{
    arguments::{AssetArgs, ContentsArgs, NodeArgs, NodeChunksArgs, SearchArgs},
    query, SpaceMcpServer,
};

#[tool_router(router = read_router, vis = "pub(super)")]
impl SpaceMcpServer {
    #[tool(
        description = "List Knovum Spaces available to the local knowledge server",
        annotations(read_only_hint = true)
    )]
    async fn list_spaces(&self) -> Result<String, McpError> {
        if let Some(policy) = self.mode.external_policy() {
            return query::list_allowed_spaces(&self.app, policy.allowed_space_ids.as_ref()).await;
        }
        if let Some(space_id) = self.space_scope.as_deref() {
            self.authorize_read(space_id).await?;
        }
        query::list_spaces(&self.app, self.space_scope.as_deref()).await
    }

    #[tool(
        description = "List current canvas resources with summaries, tags, object types, and chunk counts (including unindexed images, videos, files and notes). Start with offset=0 and limit=40; use nextOffset for further pages.",
        annotations(read_only_hint = true)
    )]
    async fn list_space_resources(
        &self,
        Parameters(args): Parameters<ContentsArgs>,
    ) -> Result<String, McpError> {
        self.require_read(&args.space_id).await?;
        query::list_space_resources(&self.app, args).await
    }

    #[tool(
        description = "Hybrid semantic and keyword search over indexed Space content. Supports '|' OR branches (e.g. 'pricing | revenue'), optional node_ids/roles filters, and mode='nodes' for a compact per-node hit survey before drilling into passages (default mode='passages' returns compact excerpts, locators, and cite ids).",
        annotations(read_only_hint = true)
    )]
    async fn search_knowledge(
        &self,
        Parameters(args): Parameters<SearchArgs>,
    ) -> Result<String, McpError> {
        self.require_read(&args.space_id).await?;
        let run_id = self.active_run_id()?;
        query::search_knowledge(&self.app, run_id.as_deref(), args).await
    }

    #[tool(
        description = "Read a node's compact overview: semantic metadata, structural outline (headings/sections with chunk offsets and summary/chapter chunks carrying cite ids), bounded preview for long documents, totalChunks, chunkRoles, and nextChunksOffset. Paginate or jump to body passages on demand with read_node_chunks.",
        annotations(read_only_hint = true)
    )]
    async fn read_node(&self, Parameters(args): Parameters<NodeArgs>) -> Result<String, McpError> {
        self.require_read(&args.space_id).await?;
        let run_id = self.active_run_id()?;
        query::read_node(&self.app, run_id.as_deref(), args).await
    }

    #[tool(
        description = "Read a node's indexed passages in natural reading order (startMs, page, slide, line, or document order), optionally filtered by role. Paginate via offset/limit, or pass around_chunk_id (with context_chunks, default 3) to jump directly to the surrounding context of a search hit. Every passage returns its cite id.",
        annotations(read_only_hint = true)
    )]
    async fn read_node_chunks(
        &self,
        Parameters(args): Parameters<NodeChunksArgs>,
    ) -> Result<String, McpError> {
        self.require_read(&args.space_id).await?;
        let run_id = self.active_run_id()?;
        query::read_node_chunks(&self.app, run_id.as_deref(), args).await
    }

    #[tool(
        description = "Resolve a canvas node at its exact asset_revision (read_node.assetRevision) to a readable local source file. For images this renders current crop/rotation/adjustments. Use the returned path with available image or file tools, then save a new result in the output workspace.",
        annotations(read_only_hint = true)
    )]
    async fn get_node_asset(
        &self,
        Parameters(args): Parameters<AssetArgs>,
    ) -> Result<String, McpError> {
        self.node_asset(args).await
    }
}

impl SpaceMcpServer {
    pub(super) async fn require_read(&self, space_id: &str) -> Result<(), McpError> {
        self.require_space(space_id)?;
        self.authorize_read(space_id).await
    }
}
