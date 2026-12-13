use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, ErrorData as McpError};

use super::{
    arguments::{
        AssetArgs, ListNodesArgs, NodeArgs, NodeChunksArgs, SearchNodesArgs, StructureArgs,
    },
    query, SpaceMcpServer,
};

#[tool_router(router = read_router, vis = "pub(super)")]
impl SpaceMcpServer {
    #[tool(
        description = "List authorized Knovum Spaces available to this session.",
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
        description = "List canvas nodes in a Space with summaries, tags, sectionId/groupId membership, lock state, and chunk counts (including unindexed images, videos, files, websites, and notes). Supports optional kind, tag, and sectionId filters; paginate with nextOffset.",
        annotations(read_only_hint = true)
    )]
    async fn list_nodes(
        &self,
        Parameters(args): Parameters<ListNodesArgs>,
    ) -> Result<String, McpError> {
        self.require_read(&args.space_id).await?;
        query::list_nodes(&self.app, args).await
    }

    #[tool(
        description = "Hybrid semantic and keyword search across one Space (`spaceId`), specific Spaces (`spaceIds`), or all authorized Spaces (when omitted). Supports '|' OR branches, optional kind/tag/sectionId/nodeIds/roles filters, mode='nodes' for per-node hit surveys or default mode='passages' for excerpts with locators and cite ids, optional `url` for canonical URL duplicate recall, and `includeObjects` for Knowledge Graph object recall.",
        annotations(read_only_hint = true)
    )]
    async fn search_nodes(
        &self,
        Parameters(args): Parameters<SearchNodesArgs>,
    ) -> Result<String, McpError> {
        query::search_nodes(self, args).await
    }

    #[tool(
        description = "Read a node's compact overview: semantic metadata, sectionId/groupId/locked state, structural outline (headings/sections with chunk offsets and summary/chapter chunks carrying cite ids), bounded preview for long documents, totalChunks, chunkRoles, and nextChunksOffset. Paginate or jump to body passages on demand with read_node_chunks.",
        annotations(read_only_hint = true)
    )]
    async fn read_node(&self, Parameters(args): Parameters<NodeArgs>) -> Result<String, McpError> {
        self.require_read(&args.space_id).await?;
        let run_id = self.active_run_id()?;
        query::read_node(&self.app, run_id.as_deref(), args).await
    }

    #[tool(
        description = "Read a node's indexed passages in natural reading order (startMs, page, slide, line, or document order), optionally filtered by role. Paginate via offset/limit, or pass aroundChunkId (with contextChunks, default 3) to jump directly to the surrounding context of a search hit. Every passage returns its cite id.",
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
        description = "Read a Space's canvas structure overview: current editRevision, Sections (sectionId, title, collapsed, autoLayout, locked, frame geometry, member nodeIds, groupIds), Groups (groupId, title, parent, member nodeIds), and unsectionedNodeIds.",
        annotations(read_only_hint = true)
    )]
    async fn get_structure(
        &self,
        Parameters(args): Parameters<StructureArgs>,
    ) -> Result<String, McpError> {
        self.require_read(&args.space_id).await?;
        query::get_structure(&self.app, args).await
    }

    #[tool(
        description = "Resolve a canvas node at its exact assetRevision (read_node.assetRevision) to a readable local source file. For images this renders current crop/rotation/adjustments. Use the returned path with available image or file tools, then save a new result in the output workspace.",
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
