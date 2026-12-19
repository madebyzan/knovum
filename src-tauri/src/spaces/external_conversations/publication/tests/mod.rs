use super::*;
use serde_json::{json, Value};

async fn fixture() -> sqlx::SqlitePool {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query("INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('space','space','Space',1,1)")
            .execute(&pool).await.unwrap();
    let mut tx = db::begin_write(&pool).await.unwrap();
    structure::initialize_empty_in_transaction(&mut tx, "space")
        .await
        .unwrap();
    tx.commit().await.unwrap();
    sqlx::query("INSERT INTO spaces_conversations(id,space_id,title,created_at,updated_at,active_branch_id) VALUES('conversation','space','Agent',1,1,'conversation')")
            .execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO spaces_runs(id,scope_kind,home_space_id,principal_kind,principal_id,kind,state,policy_snapshot,input_snapshot,budget,created_at,updated_at) VALUES('run','space','space','external_agent','session','external_agent','running','{}','{\"attachments\":[]}','{}',1,1)")
            .execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO spaces_external_agent_conversations(id,run_id,space_id,runtime_kind,title,state,created_at,updated_at,conversation_id,branch_id) VALUES('session','run','space','codex','Agent','connected',1,1,'conversation','conversation')")
            .execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO spaces_conversation_messages(id,conversation_id,branch_id,role,content,created_at) VALUES('reply','conversation','conversation','assistant','{\"parts\":[{\"type\":\"text\",\"text\":\"\"}],\"runId\":\"run\"}',1)")
            .execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO spaces_external_agent_turns(id,conversation_id,state,created_at,completed_at,message_id) VALUES('turn','session','completed',1,2,'reply')")
            .execute(&pool).await.unwrap();
    pool
}

fn output(id: &str, kind: &str) -> super::super::staging::StagedOutput {
    super::super::staging::StagedOutput {
        node: insert_node(id, kind),
        workspace_path: format!("{id}.md"),
    }
}

fn insert_node(id: &str, kind: &str) -> InsertNode {
    InsertNode {
        id: id.into(),
        kind: kind.into(),
        initial_x: 0.0,
        initial_y: 0.0,
        width: 260.0,
        height: 184.0,
        sizing_mode: structure::SizingMode::Content,
        appearance: None,
        file_subpath: None,
        data: json!({"kind":kind,"title":"Report","text":"Findings"}),
        source_chunks: Vec::new(),
    }
}

#[tokio::test]
async fn publishes_nodes_message_and_run_in_one_commit() {
    let pool = fixture().await;
    commit(
        &pool,
        "session",
        "run",
        "space",
        &[output("report", "markdown")],
    )
    .await
    .unwrap();
    let publication: (String, String, String, i64) = sqlx::query_as(
        "SELECT r.state,m.content,n.kind,e.revision FROM spaces_runs r
             JOIN spaces_conversation_messages m ON m.id='reply'
             JOIN spaces_nodes n ON n.id='report'
             JOIN spaces_edit_state e ON e.space_id='space' WHERE r.id='run'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(publication.0, "succeeded");
    assert_eq!(publication.2, "markdown");
    assert_eq!(publication.3, 1);
    let message: Value = serde_json::from_str(&publication.1).unwrap();
    assert_eq!(message["outputs"][0]["nodeId"], "report");
    // The answer links the file where the Agent wrote it; the link follows it to the node.
    assert_eq!(message["outputs"][0]["workspacePath"], "report.md");
}

#[tokio::test]
async fn invalid_output_rolls_back_all_publication_state() {
    let pool = fixture().await;
    assert!(commit(
        &pool,
        "session",
        "run",
        "space",
        &[output("good", "markdown"), output("bad", "invalid")],
    )
    .await
    .is_err());
    let node_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spaces_nodes")
        .fetch_one(&pool)
        .await
        .unwrap();
    let state: String = sqlx::query_scalar("SELECT state FROM spaces_runs WHERE id='run'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(node_count, 0);
    assert_eq!(state, "running");
}

#[tokio::test]
async fn existing_agent_created_node_is_attached_without_duplicate_import() {
    let pool = fixture().await;
    let mut tx = db::begin_write(&pool).await.unwrap();
    let mut node = insert_node("mcp-note", "markdown");
    crate::spaces::knowledge::validation::normalize_node(
        &mut tx,
        "space",
        &node.kind,
        &mut node.data,
    )
    .await
    .unwrap();
    let (mut snapshot, revision) = structure::repository::load_in_transaction(&mut tx, "space")
        .await
        .unwrap();
    structure::creation::append_content(&mut snapshot, std::slice::from_ref(&node), None).unwrap();
    nodes::insert_rows_with_actor(
        &mut tx,
        "space",
        std::slice::from_ref(&node),
        knowledge::events::EventActor::new("external_agent", Some("session")),
        2,
    )
    .await
    .unwrap();
    structure::repository::save_in_transaction(&mut tx, "space", revision, None, &mut snapshot)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    assert!(super::super::repository::has_turn_output(&pool, "turn")
        .await
        .unwrap());
    commit(&pool, "session", "run", "space", &[]).await.unwrap();
    let content: String =
        sqlx::query_scalar("SELECT content FROM spaces_conversation_messages WHERE id='reply'")
            .fetch_one(&pool)
            .await
            .unwrap();
    let content: Value = serde_json::from_str(&content).unwrap();
    assert_eq!(content["outputs"][0]["nodeId"], "mcp-note");
    let node_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spaces_nodes")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(node_count, 1);
}

#[tokio::test]
async fn a_deliverable_derives_from_the_nodes_its_turn_was_given() {
    let pool = fixture().await;
    let mut tx = db::begin_write(&pool).await.unwrap();
    crate::spaces::commands::nodes::tests::insert_many_in_transaction(
        &mut tx,
        crate::spaces::commands::nodes::contracts::InsertNodesRequest {
            space_id: "space".into(),
            mutation_id: "source-create".into(),
            target_parent_id: None,
            nodes: vec![insert_node("source", "markdown")],
        },
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    sqlx::query("UPDATE spaces_runs SET input_snapshot=$1 WHERE id='run'")
        .bind(json!({"attachments":[{"source":"node","nodeId":"source"}]}).to_string())
        .execute(&pool)
        .await
        .unwrap();
    commit(
        &pool,
        "session",
        "run",
        "space",
        &[output("derived", "markdown")],
    )
    .await
    .unwrap();
    // "总结下这个ppt" with the deck attached: the summary is the deck's derived output, so the
    // canvas draws the line and counts it on the deck, as it does for any Action's output.
    let relations: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT source_id,target_id,kind FROM spaces_relations WHERE space_id='space'",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        relations,
        [("derived".into(), "source".into(), "derives-from".into())]
    );
}

#[tokio::test]
async fn a_deliverable_derives_from_sources_cited_by_the_turn_even_without_attachments() {
    let pool = fixture().await;
    let mut tx = db::begin_write(&pool).await.unwrap();
    crate::spaces::commands::nodes::tests::insert_many_in_transaction(
        &mut tx,
        crate::spaces::commands::nodes::contracts::InsertNodesRequest {
            space_id: "space".into(),
            mutation_id: "sources-create".into(),
            target_parent_id: None,
            nodes: vec![
                insert_node("video", "markdown"),
                insert_node("brief", "markdown"),
            ],
        },
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();

    sqlx::query("UPDATE spaces_conversation_messages SET content=$1 WHERE id='reply'")
        .bind(
            json!({
                "parts": [{"type": "text", "text": "Summary citing [C2]."}],
                "runId": "run",
                "citations": [
                    {"index": 2, "state": "current", "nodeId": "video", "chunkId": "node:video"},
                    {"index": 3, "state": "detached", "nodeTitle": "Gone"}
                ]
            })
            .to_string(),
        )
        .execute(&pool)
        .await
        .unwrap();

    let brief_rev: String = sqlx::query_scalar(
        "SELECT source_revision FROM spaces_knowledge_chunks WHERE id='node:brief'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let brief_locator =
        json!({"sourceRevision": brief_rev, "location": {"kind": "node"}}).to_string();
    sqlx::query(
        "INSERT INTO spaces_run_citations(run_id,ordinal,chunk_id,source_revision,node_id,node_title,locator,quote,created_at) \
         VALUES('run',5,'node:brief',$1,'brief','Report',$2,'Findings',1)",
    )
    .bind(&brief_rev)
    .bind(&brief_locator)
    .execute(&pool)
    .await
    .unwrap();

    let mut report = output("report", "markdown");
    report.node.data["title"] = json!("Report [C5]");
    report.node.data["text"] = json!("Detailed report grounded in [C5] without ghost [C99].");
    let plain = output("summary", "markdown");

    commit(&pool, "session", "run", "space", &[report, plain])
        .await
        .unwrap();

    // `report` carries its own `[C5]` citation to `brief`, so it compacts to `[C1]`, drops `[C99]`,
    // links strictly to `brief` without pulling in `video` from the chat reply, and persists
    // Grounded document metadata with Codex as execution source; `summary` has no inline markers,
    // so it falls back to the reply's live citation (`video`) and ignores the detached `ghost`.
    let relations: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT source_id,target_id,kind FROM spaces_relations WHERE space_id='space' ORDER BY source_id,target_id",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        relations,
        [
            ("report".into(), "brief".into(), "derives-from".into()),
            ("summary".into(), "video".into(), "derives-from".into()),
        ]
    );

    let (title, text): (String, String) = sqlx::query_as(
        "SELECT json_extract(data,'$.title'), json_extract(data,'$.text') FROM spaces_nodes WHERE id='report'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(title, "Report");
    assert_eq!(text, "Detailed report grounded in [C1] without ghost.");

    let (action_kind, citations_raw, source_raw): (String, String, String) = sqlx::query_as(
        "SELECT d.action_kind, g.citations, g.execution_source \
         FROM spaces_knowledge_derivations d \
         JOIN spaces_grounded_documents g ON g.derivation_id=d.id \
         WHERE d.output_node_id='report' AND d.status='completed'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(action_kind, "generate-document");
    let citations: Value = serde_json::from_str(&citations_raw).unwrap();
    crate::spaces::knowledge::grounding::validate_citation_snapshots(&citations).unwrap();
    assert_eq!(citations.as_array().unwrap().len(), 1);
    assert_eq!(citations[0]["index"], 1);
    assert_eq!(citations[0]["nodeId"], "brief");
    assert_eq!(
        serde_json::from_str::<Value>(&source_raw).unwrap(),
        json!({"type": "agent", "runtimeKind": "codex"})
    );

    let input_roles: Vec<(String, String)> = sqlx::query_as(
        "SELECT i.node_id, i.role \
         FROM spaces_knowledge_derivation_inputs i \
         JOIN spaces_knowledge_derivations d ON d.id=i.derivation_id \
         WHERE d.output_node_id='report' ORDER BY i.position",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(input_roles, vec![("brief".into(), "primary".into())]);
}

#[tokio::test]
async fn cancel_request_prevents_publication() {
    let pool = fixture().await;
    sqlx::query("UPDATE spaces_runs SET cancel_requested_at=3 WHERE id='run'")
        .execute(&pool)
        .await
        .unwrap();
    assert!(commit(
        &pool,
        "session",
        "run",
        "space",
        &[output("late", "markdown")],
    )
    .await
    .is_err());
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spaces_nodes")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

#[tokio::test]
async fn disconnected_session_keeps_completed_turn_outputs_retryable() {
    let pool = fixture().await;
    super::super::runtime::lifecycle::mark_disconnected(
        &pool,
        "session",
        "run",
        "ACP finish failed",
    )
    .await
    .unwrap();
    commit(
        &pool,
        "session",
        "run",
        "space",
        &[output("report", "markdown")],
    )
    .await
    .unwrap();
    let state: String = sqlx::query_scalar("SELECT state FROM spaces_runs WHERE id='run'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(state, "succeeded");
}
#[tokio::test]
async fn publication_failure_is_retryable_and_receipts_are_released_atomically() {
    let pool = fixture().await;
    sqlx::query("UPDATE spaces_runs SET state='failed',completed_at=3 WHERE id='run'")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE spaces_external_agent_conversations SET output_publication_state='failed',output_publication_error='Disk full' WHERE id='session'")
            .execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO spaces_external_output_staging(run_id,path,role,created_at) VALUES('run','/managed/report','asset',1)")
            .execute(&pool).await.unwrap();
    commit(
        &pool,
        "session",
        "run",
        "space",
        &[output("report", "markdown")],
    )
    .await
    .unwrap();
    let state: (String, String, i64) = sqlx::query_as(
            "SELECT r.state,c.output_publication_state,(SELECT COUNT(*) FROM spaces_external_output_staging) FROM spaces_runs r JOIN spaces_external_agent_conversations c ON c.run_id=r.id WHERE r.id='run'")
            .fetch_one(&pool).await.unwrap();
    assert_eq!(state, ("succeeded".into(), "committed".into(), 0));
    assert!(commit(
        &pool,
        "session",
        "run",
        "space",
        &[output("duplicate", "markdown")],
    )
    .await
    .is_err());
    let actor: String = sqlx::query_scalar("SELECT actor_id FROM spaces_knowledge_events WHERE entity_id='report' AND event_kind='created'")
            .fetch_one(&pool).await.unwrap();
    assert_eq!(actor, "session");
}

#[tokio::test]
async fn unfinished_children_block_publication_and_failed_children_are_visible() {
    let pool = fixture().await;
    sqlx::query("INSERT INTO spaces_runs(id,scope_kind,home_space_id,parent_run_id,principal_kind,principal_id,kind,state,policy_snapshot,input_snapshot,budget,created_at,updated_at) VALUES('child','space','space','run','external_agent','session','action','running','{}','{}','{}',1,1)")
            .execute(&pool).await.unwrap();
    assert!(commit(
        &pool,
        "session",
        "run",
        "space",
        &[output("too-early", "markdown")],
    )
    .await
    .is_err());
    sqlx::query("UPDATE spaces_runs SET state='failed',completed_at=3 WHERE id='child'")
        .execute(&pool)
        .await
        .unwrap();
    commit(
        &pool,
        "session",
        "run",
        "space",
        &[output("report", "markdown")],
    )
    .await
    .unwrap();
    let state: String = sqlx::query_scalar("SELECT state FROM spaces_runs WHERE id='run'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(state, "completed_with_errors");
}

#[tokio::test]
async fn cancelling_run_immediately_cancels_all_descendants() {
    let pool = fixture().await;
    for (id, parent) in [("child", "run"), ("grandchild", "child")] {
        sqlx::query("INSERT INTO spaces_runs(id,scope_kind,home_space_id,parent_run_id,principal_kind,principal_id,kind,state,policy_snapshot,input_snapshot,budget,created_at,updated_at) VALUES($1,'space','space',$2,'external_agent','session','action','running','{}','{}','{}',1,1)")
                .bind(id).bind(parent).execute(&pool).await.unwrap();
    }
    crate::spaces::runs::request_cancellation(&pool, "run")
        .await
        .unwrap();
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spaces_runs WHERE cancel_requested_at IS NOT NULL AND execution_epoch=1")
            .fetch_one(&pool).await.unwrap();
    assert_eq!(count, 3);
    assert!(commit(&pool, "session", "run", "space", &[]).await.is_err());
}
