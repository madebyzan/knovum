-- Additive performance indexes for core user journeys:
-- 1. Conversation pagination without TEMP B-TREE (created_at + implicit trailing rowid).
-- 2. Conversation draft cleanup by conversation_id without full table scan.
-- 3. Knowledge chunk indexing/rebuild order without full-space scan + sort.
-- 4. Enrichment job recent-activity lookups by updated_at.
-- 5. Active node metadata covering index to avoid reading multi-MB data overflow pages.

CREATE INDEX spaces_conversation_messages_branch_order
  ON spaces_conversation_messages(conversation_id, branch_id, created_at);

CREATE INDEX spaces_conversation_drafts_conversation
  ON spaces_conversation_drafts(conversation_id);

CREATE INDEX spaces_knowledge_chunks_space_updated
  ON spaces_knowledge_chunks(space_id, updated_at, id);

CREATE INDEX spaces_enrichment_jobs_updated
  ON spaces_enrichment_jobs(updated_at);

CREATE INDEX spaces_nodes_active_meta
  ON spaces_nodes(
    space_id,
    id,
    kind,
    json_extract(data, '$.title'),
    json_extract(data, '$.knowledgeRevision'),
    json_extract(data, '$.sourceRevision')
  )
  WHERE deleted_at IS NULL;
