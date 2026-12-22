use serde_json::json;

use crate::spaces::{
    action_execution::{
        self,
        node_actions::{create, delete, update},
    },
    authorization::{Principal, PrincipalKind},
    db, structure,
};

#[tokio::test]
async fn creates_note_and_markdown_nodes_and_rejects_cross_space_media() {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query("INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1),('s2','space','S2',1,1)")
        .execute(&pool)
        .await
        .unwrap();
    let mut init_tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s1")
        .await
        .unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s2")
        .await
        .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "img1",
        "image",
        json!({"kind":"image","title":"Fox","fileName":"fox.png","assetPath":"/assets/fox.png"}),
    )
    .await
    .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "vid1",
        "video",
        json!({"kind":"video","title":"Clip","fileName":"clip.mp4","assetPath":"/assets/clip.mp4"}),
    )
    .await
    .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s2",
        "img2",
        "image",
        json!({"kind":"image","title":"Other","fileName":"other.png","assetPath":"/assets/other.png"}),
    )
    .await
    .unwrap();
    init_tx.commit().await.unwrap();

    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "task-1".into(),
    };
    let mut tx = db::begin_write(&pool).await.unwrap();

    let note_receipt = create::execute(
        &mut tx,
        None,
        &principal,
        None,
        "s1",
        &json!({
            "kind": "note",
            "title": "Quick note",
            "content": "Line one\nLine two"
        }),
        None,
        2,
    )
    .await
    .unwrap();
    let note_id = note_receipt["nodeId"].as_str().unwrap();
    let note_kind: String = sqlx::query_scalar("SELECT kind FROM spaces_nodes WHERE id=$1")
        .bind(note_id)
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(note_kind, "note");

    let receipt = create::execute(
        &mut tx,
        None,
        &principal,
        None,
        "s1",
        &json!({
            "kind": "markdown",
            "title": "补星星的小狐狸",
            "content": "# 补星星的小狐狸\n\n![小狐狸](knovum-node://img1)\n\n![片段](knovum-node://vid1)\n\n正文。"
        }),
        None,
        3,
    )
    .await
    .unwrap();
    let node_id = receipt["nodeId"].as_str().unwrap();
    let saved_text: String =
        sqlx::query_scalar("SELECT json_extract(data,'$.text') FROM spaces_nodes WHERE id=$1")
            .bind(node_id)
            .fetch_one(&mut *tx)
            .await
            .unwrap();
    assert!(saved_text.contains("%2Fassets%2Ffox.png"));
    assert!(saved_text.contains("%2Fassets%2Fclip.mp4"));
    assert!(!saved_text.contains("knovum-node://"));

    let cross_space = create::execute(
        &mut tx,
        None,
        &principal,
        None,
        "s1",
        &json!({
            "kind": "markdown",
            "title": "Bad",
            "content": "![Other](knovum-node://img2)"
        }),
        None,
        4,
    )
    .await;
    assert!(cross_space.is_err());
}

#[tokio::test]
async fn create_node_markdown_with_run_citations_records_grounded_document_and_lineage() {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut init_tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s1")
        .await
        .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "src1",
        "markdown",
        json!({"kind":"markdown","title":"Source One","text":"Alpha fact"}),
    )
    .await
    .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "src2",
        "markdown",
        json!({"kind":"markdown","title":"Source Two","text":"Beta fact"}),
    )
    .await
    .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "src3",
        "markdown",
        json!({"kind":"markdown","title":"Source Three","text":"Gamma fact"}),
    )
    .await
    .unwrap();
    init_tx.commit().await.unwrap();

    let frozen_target = serde_json::to_string(&knovum_ai::contracts::ModelExecutionTarget {
        provider: "openai".into(),
        model: "gpt-5".into(),
        base_url: "https://api.openai.com/v1".into(),
        temperature: 0.2,
        secret_key: "cred".into(),
        capabilities: vec![knovum_ai::contracts::ExecutionCapability::TextGeneration],
        privacy_tier: knovum_ai::contracts::PrivacyTier::Standard,
    })
    .unwrap();
    sqlx::raw_sql(
        r#"INSERT INTO spaces_conversations(id,space_id,title,created_at,updated_at,active_branch_id)
             VALUES('conv','s1','Chat',1,1,'conv');
           INSERT INTO spaces_authorization_grants(id,principal_kind,principal_id,scope_kind,home_space_id,read_space_ids,write_space_ids,action_ids,valid_until,created_at)
             VALUES('grant','builtin_agent','task-1','space','s1','["s1"]','["s1"]','["create-node"]',999999,1);
           INSERT INTO spaces_runs(id,scope_kind,home_space_id,principal_kind,principal_id,kind,state,policy_snapshot,input_snapshot,budget,created_at,updated_at)
             VALUES('run-1','space','s1','builtin_agent','task-1','builtin_agent','running','{}','{}','{}',1,1);"#,
    )
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spaces_builtin_agent_execution_segments(id,conversation_id,branch_id,execution_revision,graph_version,frozen_target,model_profile,target_selection,catalog_digest,created_at) \
         VALUES('seg-1','conv','conv','rev-1','v1',$1,'{}','{}','0000000000000000000000000000000000000000000000000000000000000000',1)",
    )
    .bind(frozen_target)
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spaces_builtin_agent_tasks(id,run_id,conversation_id,branch_id,grant_id,model_binding,catalog_digest,segment_id,input_id,created_at,updated_at) \
         VALUES('task-1','run-1','conv','conv','grant','{}','0000000000000000000000000000000000000000000000000000000000000000','seg-1','input-1',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();

    for (ordinal, node_id, title, quote) in [
        (2_i64, "src1", "Source One", "Alpha fact"),
        (7_i64, "src2", "Source Two", "Beta fact"),
    ] {
        let rev: String =
            sqlx::query_scalar("SELECT source_revision FROM spaces_knowledge_chunks WHERE id=$1")
                .bind(format!("node:{node_id}"))
                .fetch_one(&pool)
                .await
                .unwrap();
        let locator = json!({"sourceRevision": rev, "location": {"kind": "node"}}).to_string();
        sqlx::query(
            "INSERT INTO spaces_run_citations(run_id,ordinal,chunk_id,source_revision,node_id,node_title,locator,quote,created_at) \
             VALUES('run-1',$1,$2,$3,$4,$5,$6,$7,1)",
        )
        .bind(ordinal)
        .bind(format!("node:{node_id}"))
        .bind(&rev)
        .bind(node_id)
        .bind(title)
        .bind(locator)
        .bind(quote)
        .execute(&pool)
        .await
        .unwrap();
    }

    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "task-1".into(),
    };
    let mut tx = db::begin_write(&pool).await.unwrap();
    let receipt = create::execute(
        &mut tx,
        None,
        &principal,
        Some("run-1"),
        "s1",
        &json!({
            "kind": "markdown",
            "title": "Synthesis Report [C7]",
            "content": "# Synthesis Report [C7]\n\nFirst beta [C7], then alpha [C2], ignore ghost [C99]."
        }),
        None,
        10,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();

    let node_id = receipt["nodeId"].as_str().unwrap();
    let (title, text): (String, String) = sqlx::query_as(
        "SELECT json_extract(data,'$.title'), json_extract(data,'$.text') FROM spaces_nodes WHERE id=$1",
    )
    .bind(node_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(title, "Synthesis Report");
    assert_eq!(text, "First beta [C1], then alpha [C2], ignore ghost.");

    let relations: Vec<(String, String)> = sqlx::query_as(
        "SELECT target_id,kind FROM spaces_relations WHERE space_id='s1' AND source_id=$1 ORDER BY target_id",
    )
    .bind(node_id)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        relations,
        vec![
            ("src1".into(), "derives-from".into()),
            ("src2".into(), "derives-from".into()),
        ]
    );

    let (action_kind, citations_raw, source_raw): (String, String, String) = sqlx::query_as(
        "SELECT d.action_kind, g.citations, g.execution_source \
         FROM spaces_knowledge_derivations d \
         JOIN spaces_grounded_documents g ON g.derivation_id=d.id \
         WHERE d.output_node_id=$1 AND d.status='completed'",
    )
    .bind(node_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(action_kind, "generate-document");
    let citations: serde_json::Value = serde_json::from_str(&citations_raw).unwrap();
    assert_eq!(citations.as_array().unwrap().len(), 2);
    assert_eq!(citations[0]["index"], 1);
    assert_eq!(citations[0]["nodeId"], "src2");
    assert_eq!(citations[1]["index"], 2);
    assert_eq!(citations[1]["nodeId"], "src1");
    let execution_source: serde_json::Value = serde_json::from_str(&source_raw).unwrap();
    assert_eq!(
        execution_source,
        json!({"type": "model", "provider": "openai", "model": "gpt-5"})
    );

    let input_roles: Vec<(String, String)> = sqlx::query_as(
        "SELECT i.node_id, i.role \
         FROM spaces_knowledge_derivation_inputs i \
         JOIN spaces_knowledge_derivations d ON d.id=i.derivation_id \
         WHERE d.output_node_id=$1 ORDER BY i.position",
    )
    .bind(node_id)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        input_roles,
        vec![
            ("src2".into(), "primary".into()),
            ("src1".into(), "source".into()),
        ]
    );
}

#[tokio::test]
async fn update_node_enforces_optimistic_lock_preserves_or_regrounds_citations_and_blocks_non_editable(
) {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut init_tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s1")
        .await
        .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "src1",
        "markdown",
        json!({"kind":"markdown","title":"Source One","text":"Alpha fact"}),
    )
    .await
    .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "src2",
        "markdown",
        json!({"kind":"markdown","title":"Source Two","text":"Beta fact"}),
    )
    .await
    .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "src3",
        "markdown",
        json!({"kind":"markdown","title":"Source Three","text":"Gamma fact"}),
    )
    .await
    .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "img1",
        "image",
        json!({"kind":"image","title":"Photo","fileName":"p.png","assetPath":"/assets/p.png"}),
    )
    .await
    .unwrap();
    init_tx.commit().await.unwrap();

    let frozen_target = serde_json::to_string(&knovum_ai::contracts::ModelExecutionTarget {
        provider: "openai".into(),
        model: "gpt-5".into(),
        base_url: "https://api.openai.com/v1".into(),
        temperature: 0.2,
        secret_key: "cred".into(),
        capabilities: vec![knovum_ai::contracts::ExecutionCapability::TextGeneration],
        privacy_tier: knovum_ai::contracts::PrivacyTier::Standard,
    })
    .unwrap();
    sqlx::raw_sql(
        r#"INSERT INTO spaces_conversations(id,space_id,title,created_at,updated_at,active_branch_id)
             VALUES('conv','s1','Chat',1,1,'conv');
           INSERT INTO spaces_authorization_grants(id,principal_kind,principal_id,scope_kind,home_space_id,read_space_ids,write_space_ids,action_ids,valid_until,created_at)
             VALUES('grant','builtin_agent','task-1','space','s1','["s1"]','["s1"]','["create-node","update-node"]',999999,1);
           INSERT INTO spaces_runs(id,scope_kind,home_space_id,principal_kind,principal_id,kind,state,policy_snapshot,input_snapshot,budget,created_at,updated_at)
             VALUES('run-1','space','s1','builtin_agent','task-1','builtin_agent','running','{}','{}','{}',1,1),
                   ('run-2','space','s1','builtin_agent','task-2','builtin_agent','running','{}','{}','{}',2,2);"#,
    )
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spaces_builtin_agent_execution_segments(id,conversation_id,branch_id,execution_revision,graph_version,frozen_target,model_profile,target_selection,catalog_digest,created_at) \
         VALUES('seg-1','conv','conv','rev-1','v1',$1,'{}','{}','0000000000000000000000000000000000000000000000000000000000000000',1)",
    )
    .bind(frozen_target)
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spaces_builtin_agent_tasks(id,run_id,conversation_id,branch_id,grant_id,model_binding,catalog_digest,segment_id,input_id,created_at,updated_at) \
         VALUES('task-1','run-1','conv','conv','grant','{}','0000000000000000000000000000000000000000000000000000000000000000','seg-1','input-1',1,1),
               ('task-2','run-2','conv','conv','grant','{}','0000000000000000000000000000000000000000000000000000000000000000','seg-1','input-2',2,2)",
    )
    .execute(&pool)
    .await
    .unwrap();

    for (run_id, ordinal, node_id, title, quote) in [
        ("run-1", 1_i64, "src1", "Source One", "Alpha fact"),
        ("run-1", 2_i64, "src2", "Source Two", "Beta fact"),
        ("run-2", 4_i64, "src2", "Source Two", "Beta fact"),
    ] {
        let rev: String =
            sqlx::query_scalar("SELECT source_revision FROM spaces_knowledge_chunks WHERE id=$1")
                .bind(format!("node:{node_id}"))
                .fetch_one(&pool)
                .await
                .unwrap();
        let locator = json!({"sourceRevision": rev, "location": {"kind": "node"}}).to_string();
        sqlx::query(
            "INSERT INTO spaces_run_citations(run_id,ordinal,chunk_id,source_revision,node_id,node_title,locator,quote,created_at) \
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,1)",
        )
        .bind(run_id)
        .bind(ordinal)
        .bind(format!("node:{node_id}"))
        .bind(&rev)
        .bind(node_id)
        .bind(title)
        .bind(locator)
        .bind(quote)
        .execute(&pool)
        .await
        .unwrap();
    }

    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "task-1".into(),
    };
    let mut tx = db::begin_write(&pool).await.unwrap();
    let created = create::execute(
        &mut tx,
        None,
        &principal,
        Some("run-1"),
        "s1",
        &json!({
            "kind": "markdown",
            "title": "Draft",
            "content": "Alpha claim [C1]. Beta claim [C2]."
        }),
        None,
        10,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    let doc_id = created["nodeId"].as_str().unwrap();
    let rev1 = created["knowledgeRevision"].as_str().unwrap().to_owned();

    // 1. Stale revision must fail with node_content_stale.
    let mut tx = db::begin_write(&pool).await.unwrap();
    let stale = update::execute(
        &mut tx,
        &principal,
        Some("run-2"),
        "s1",
        &json!({
            "nodeId": doc_id,
            "expectedKnowledgeRevision": "node1:stale",
            "title": "Renamed"
        }),
        11,
    )
    .await
    .unwrap_err();
    assert_eq!(
        stale.code,
        crate::foundation::app_error::AppErrorCode::NodeContentStale
    );
    tx.rollback().await.unwrap();

    // 2. Non-editable image node allows metadata updates (title/tags/locked) but rejects body edits.
    let mut tx = db::begin_write(&pool).await.unwrap();
    let img_rev: String = sqlx::query_scalar(
        "SELECT json_extract(data,'$.knowledgeRevision') FROM spaces_nodes WHERE id='img1'",
    )
    .fetch_one(&mut *tx)
    .await
    .unwrap();
    let non_editable = update::execute(
        &mut tx,
        &principal,
        None,
        "s1",
        &json!({
            "nodeId": "img1",
            "expectedKnowledgeRevision": img_rev,
            "content": "Cannot overwrite image binary with text"
        }),
        11,
    )
    .await
    .unwrap_err();
    assert!(non_editable.message.contains("node-content-not-editable"));
    tx.rollback().await.unwrap();

    // 3. Surgical `edits` on an already-grounded document must stay in its existing citation
    //    namespace even when `run-2` also read an unrelated external source at ordinal `1`,
    //    preserving untouched `[C1] -> src1`, pruning deleted `[C2]`, and clearing any cached
    //    `tiptapContent` AST so Tiptap editor and export re-parse the updated Markdown.
    let src3_rev: String = sqlx::query_scalar(
        "SELECT source_revision FROM spaces_knowledge_chunks WHERE id='node:src3'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let src3_locator =
        json!({"sourceRevision": src3_rev, "location": {"kind": "node"}}).to_string();
    sqlx::query(
        "INSERT INTO spaces_run_citations(run_id,ordinal,chunk_id,source_revision,node_id,node_title,locator,quote,created_at) \
         VALUES('run-2',1,'node:src3',$1,'src3','Source Three',$2,'Gamma fact',2)",
    )
    .bind(&src3_rev)
    .bind(&src3_locator)
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE spaces_nodes SET data=json_set(data,'$.tiptapContent',json('{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\"}]}')) WHERE id=$1",
    )
    .bind(doc_id)
    .execute(&pool)
    .await
    .unwrap();
    let mut tx = db::begin_write(&pool).await.unwrap();
    let copyedited = update::execute(
        &mut tx,
        &principal,
        Some("run-2"),
        "s1",
        &json!({
            "nodeId": doc_id,
            "expectedKnowledgeRevision": rev1,
            "edits": [
                {"oldText": "Alpha claim [C1]. Beta claim [C2].", "newText": "Refined alpha claim [C1]."}
            ]
        }),
        12,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    let rev2 = copyedited["knowledgeRevision"].as_str().unwrap().to_owned();
    assert_ne!(rev2, rev1);

    let (text, tiptap_content, citations_raw): (String, Option<String>, String) = sqlx::query_as(
        "SELECT json_extract(n.data,'$.text'), json_extract(n.data,'$.tiptapContent'), g.citations \
         FROM spaces_nodes n \
         JOIN spaces_knowledge_derivations d ON d.output_node_id=n.id \
         JOIN spaces_grounded_documents g ON g.derivation_id=d.id \
         WHERE n.id=$1",
    )
    .bind(doc_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(text, "Refined alpha claim [C1].");
    assert!(tiptap_content.is_none());
    let preserved: serde_json::Value = serde_json::from_str(&citations_raw).unwrap();
    assert_eq!(preserved.as_array().unwrap().len(), 1);
    assert_eq!(preserved[0]["index"], 1);
    assert_eq!(preserved[0]["nodeId"], "src1");

    // 4. Full rewrite citing a new external Run passage [C4] compacts to [C1] and re-grounds cleanly.
    let mut tx = db::begin_write(&pool).await.unwrap();
    update::execute(
        &mut tx,
        &principal,
        Some("run-2"),
        "s1",
        &json!({
            "nodeId": doc_id,
            "expectedKnowledgeRevision": rev2,
            "title": "Final Draft",
            "content": "Fresh conclusion grounded in beta [C4]."
        }),
        13,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    let (final_title, final_text, final_citations_raw): (String, String, String) = sqlx::query_as(
        "SELECT json_extract(n.data,'$.title'), json_extract(n.data,'$.text'), g.citations \
         FROM spaces_nodes n \
         JOIN spaces_knowledge_derivations d ON d.output_node_id=n.id \
         JOIN spaces_grounded_documents g ON g.derivation_id=d.id \
         WHERE n.id=$1",
    )
    .bind(doc_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(final_title, "Final Draft");
    assert_eq!(final_text, "Fresh conclusion grounded in beta [C1].");
    let regrounded: serde_json::Value = serde_json::from_str(&final_citations_raw).unwrap();
    assert_eq!(regrounded.as_array().unwrap().len(), 1);
    assert_eq!(regrounded[0]["index"], 1);
    assert_eq!(regrounded[0]["nodeId"], "src2");
}

#[tokio::test]
async fn delete_nodes_removes_canvas_nodes_with_undo_history_and_rejects_missing_nodes() {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut init_tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s1")
        .await
        .unwrap();
    init_tx.commit().await.unwrap();

    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "task-1".into(),
    };
    let mut tx = db::begin_write(&pool).await.unwrap();
    let n1 = create::execute(
        &mut tx,
        None,
        &principal,
        None,
        "s1",
        &json!({"kind":"note","title":"One","content":"First"}),
        None,
        2,
    )
    .await
    .unwrap();
    let n2 = create::execute(
        &mut tx,
        None,
        &principal,
        None,
        "s1",
        &json!({"kind":"markdown","title":"Two","content":"Second"}),
        None,
        3,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    let id1 = n1["nodeId"].as_str().unwrap();
    let id2 = n2["nodeId"].as_str().unwrap();

    let mut tx = db::begin_write(&pool).await.unwrap();
    let deleted = delete::execute(
        &mut tx,
        &principal,
        "inv-delete-1",
        "s1",
        &json!({"nodeIds": [id1, id2]}),
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    assert_eq!(deleted["deletedNodeIds"], json!([id1, id2]));
    let active_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_nodes WHERE space_id='s1' AND deleted_at IS NULL",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(active_count, 0);

    // Undo via structure history restores both deleted nodes cleanly.
    let mut tx = db::begin_write(&pool).await.unwrap();
    let (snapshot, revision) = structure::repository::load_in_transaction(&mut tx, "s1")
        .await
        .unwrap();
    structure::history::apply(&mut tx, "s1", revision, &snapshot, false)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    let restored_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_nodes WHERE space_id='s1' AND deleted_at IS NULL",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(restored_count, 2);

    // Deleting an unknown node fails cleanly.
    let mut tx = db::begin_write(&pool).await.unwrap();
    let missing = delete::execute(
        &mut tx,
        &principal,
        "inv-delete-missing",
        "s1",
        &json!({"nodeIds": ["does-not-exist"]}),
    )
    .await
    .unwrap_err();
    assert!(missing.message.contains("node-unavailable"));
}

#[tokio::test]
async fn update_node_updates_metadata_tags_and_lock_across_node_kinds_and_guards_locked_nodes() {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut init_tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s1")
        .await
        .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "img1",
        "image",
        json!({"kind":"image","title":"Photo","fileName":"p.png","assetPath":"/assets/p.png","tags":["raw"]}),
    )
    .await
    .unwrap();
    super::insert_source_in_transaction(
        &mut init_tx,
        "s1",
        "cred1",
        "credential",
        json!({"kind":"credential","title":"Secret","credentialKind":"api-key"}),
    )
    .await
    .unwrap();
    init_tx.commit().await.unwrap();

    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "task-meta".into(),
    };

    // 1. Update title, tags, and lock on an image node.
    let img_rev: String = sqlx::query_scalar(
        "SELECT json_extract(data,'$.knowledgeRevision') FROM spaces_nodes WHERE id='img1'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let mut tx = db::begin_write(&pool).await.unwrap();
    let r1 = update::execute(
        &mut tx,
        &principal,
        None,
        "s1",
        &json!({
            "nodeId": "img1",
            "expectedKnowledgeRevision": img_rev,
            "title": "Cover Art",
            "addTags": ["hero", "featured"],
            "removeTags": ["raw"],
            "locked": true
        }),
        10,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    assert_eq!(r1["locked"], true);
    let rev2 = r1["knowledgeRevision"].as_str().unwrap().to_owned();
    let saved: serde_json::Value = serde_json::from_str(
        &sqlx::query_scalar::<_, String>("SELECT data FROM spaces_nodes WHERE id='img1'")
            .fetch_one(&pool)
            .await
            .unwrap(),
    )
    .unwrap();
    assert_eq!(saved["title"], "Cover Art");
    assert_eq!(saved["tags"], json!(["hero", "featured"]));

    // 2. While locked, metadata edits must be rejected.
    let mut tx = db::begin_write(&pool).await.unwrap();
    let locked_err = update::execute(
        &mut tx,
        &principal,
        None,
        "s1",
        &json!({
            "nodeId": "img1",
            "expectedKnowledgeRevision": rev2,
            "setTags": ["override"]
        }),
        11,
    )
    .await
    .unwrap_err();
    assert!(locked_err.message.contains("node-locked"));
    tx.rollback().await.unwrap();

    // 3. Unlock + setTags in one call succeeds.
    let mut tx = db::begin_write(&pool).await.unwrap();
    let r2 = update::execute(
        &mut tx,
        &principal,
        None,
        "s1",
        &json!({
            "nodeId": "img1",
            "expectedKnowledgeRevision": rev2,
            "setTags": ["final"],
            "locked": false
        }),
        12,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    assert_eq!(r2["locked"], false);
    let saved_tags: String =
        sqlx::query_scalar("SELECT json_extract(data,'$.tags') FROM spaces_nodes WHERE id='img1'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&saved_tags).unwrap(),
        json!(["final"])
    );

    // 4. Protected system nodes (credential) cannot be mutated through update-node.
    let mut tx = db::begin_write(&pool).await.unwrap();
    let protected_err = update::execute(
        &mut tx,
        &principal,
        None,
        "s1",
        &json!({
            "nodeId": "cred1",
            "locked": true
        }),
        13,
    )
    .await
    .unwrap_err();
    assert!(protected_err.message.contains("node-protected"));
    tx.rollback().await.unwrap();
}

#[tokio::test]
async fn create_node_normalizes_knovum_node_links_populates_wikilinks_and_supports_code_tags_and_section(
) {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1),('s2','space','S2',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut init_tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s1")
        .await
        .unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s2")
        .await
        .unwrap();
    for (id, space, title) in [
        ("alpha", "s1", "Alpha Spec"),
        ("dup1", "s1", "Shared Name"),
        ("dup2", "s1", "Shared Name"),
        ("pipe1", "s1", "Pipe|Title"),
        ("other", "s2", "Foreign"),
    ] {
        super::insert_source_in_transaction(
            &mut init_tx,
            space,
            id,
            "markdown",
            json!({"kind":"markdown","title":title,"text":"body"}),
        )
        .await
        .unwrap();
    }
    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "task-links".into(),
    };
    let sec_receipt = action_execution::structure_actions::create_section(
        &mut init_tx,
        &principal,
        "s1",
        &json!({"title": "Research"}),
    )
    .await
    .unwrap();
    let section_id = sec_receipt["sectionId"].as_str().unwrap().to_owned();
    init_tx.commit().await.unwrap();

    let mut tx = db::begin_write(&pool).await.unwrap();
    let created = create::execute(
        &mut tx,
        None,
        &principal,
        None,
        "s1",
        &json!({
            "kind": "markdown",
            "title": "Synthesis",
            "tags": ["research", "links"],
            "sectionId": section_id,
            "content": "See [the spec](knovum-node://alpha), [Alpha Spec](knovum-node://alpha), [first dup](knovum-node://dup1), [pipe](knovum-node://pipe1), and `[ignored](knovum-node://missing)`."
        }),
        None,
        10,
    )
    .await
    .unwrap();
    let doc_id = created["nodeId"].as_str().unwrap().to_owned();

    // Also create a code node inside the same section using a pre-prepared capture.
    let prepared_code = crate::spaces::ingestion::contracts::PreparedCapture {
        kind: "code",
        title: "Runner".into(),
        data: json!({
            "kind": "code",
            "title": "Runner",
            "previewLanguage": "rust",
            "fileName": "runner.rs",
            "assetPath": "/managed/runner.rs",
            "previewText": "fn main() {}"
        }),
        width: 360.0,
        height: 240.0,
        created_asset_path: None,
    };
    let code_created = create::execute(
        &mut tx,
        None,
        &principal,
        None,
        "s1",
        &json!({
            "kind": "code",
            "title": "Runner",
            "content": "fn main() {}",
            "language": "rust",
            "tags": ["code"],
            "sectionId": section_id
        }),
        Some(prepared_code),
        11,
    )
    .await
    .unwrap();
    let code_id = code_created["nodeId"].as_str().unwrap().to_owned();
    tx.commit().await.unwrap();

    let saved_text: String =
        sqlx::query_scalar("SELECT json_extract(data,'$.text') FROM spaces_nodes WHERE id=$1")
            .bind(&doc_id)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(
        saved_text.contains("[[Alpha Spec|the spec]]"),
        "{saved_text}"
    );
    assert!(saved_text.contains("[[Alpha Spec]]"), "{saved_text}");
    assert!(
        saved_text.contains("[first dup](knovum-node://dup1)"),
        "{saved_text}"
    );
    assert!(
        saved_text.contains("[pipe](knovum-node://pipe1)"),
        "{saved_text}"
    );
    assert!(
        saved_text.contains("`[ignored](knovum-node://missing)`"),
        "{saved_text}"
    );

    let wikilink_targets: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT target_node_id FROM spaces_wikilinks WHERE space_id='s1' AND source_node_id=$1 ORDER BY target_node_id",
    )
    .bind(&doc_id)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(wikilink_targets, vec!["alpha", "dup1", "pipe1"]);

    let relation_targets: Vec<String> = sqlx::query_scalar(
        "SELECT target_id FROM spaces_relations WHERE space_id='s1' AND source_id=$1 AND origin='wikilink' ORDER BY target_id",
    )
    .bind(&doc_id)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(relation_targets, vec!["alpha", "dup1", "pipe1"]);

    let code_lang: String = sqlx::query_scalar(
        "SELECT json_extract(data,'$.previewLanguage') FROM spaces_nodes WHERE id=$1",
    )
    .bind(&code_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(code_lang, "rust");

    let mut read_tx = pool.begin().await.unwrap();
    let doc_view =
        crate::spaces::queries::knowledge_projection::load_node(&mut read_tx, "s1", &doc_id)
            .await
            .unwrap();
    assert_eq!(doc_view["sectionId"], section_id);
    assert_eq!(doc_view["data"]["tags"], json!(["research", "links"]));
    drop(read_tx);

    // Cross-space knovum-node:// link must be rejected.
    let mut err_tx = db::begin_write(&pool).await.unwrap();
    let cross_err = create::execute(
        &mut err_tx,
        None,
        &principal,
        None,
        "s1",
        &json!({
            "kind": "markdown",
            "title": "Bad Link",
            "content": "See [Foreign](knovum-node://other)"
        }),
        None,
        12,
    )
    .await;
    assert!(cross_err.is_err());
    err_tx.rollback().await.unwrap();
}

#[tokio::test]
async fn capture_webpage_deduplicates_normalized_urls_and_places_in_section() {
    use crate::spaces::action_execution::node_actions::capture_webpage;

    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut init_tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s1")
        .await
        .unwrap();
    let principal = Principal {
        kind: PrincipalKind::ExternalAgent,
        id: "client-1".into(),
    };
    let sec = action_execution::structure_actions::create_section(
        &mut init_tx,
        &principal,
        "s1",
        &json!({"title": "Inbox"}),
    )
    .await
    .unwrap();
    let section_id = sec["sectionId"].as_str().unwrap().to_owned();
    init_tx.commit().await.unwrap();

    let mut tx = db::begin_write(&pool).await.unwrap();
    let first = capture_webpage::execute(
        &mut tx,
        &principal,
        "s1",
        &json!({
            "url": "https://example.com/posts/hello?utm_source=rss#top",
            "title": "Hello Post",
            "description": "Summary text",
            "tags": ["web", "reading"],
            "sectionId": section_id
        }),
        10,
    )
    .await
    .unwrap();
    assert_eq!(first["alreadyExists"], false);
    let node_id = first["nodeId"].as_str().unwrap().to_owned();

    let second = capture_webpage::execute(
        &mut tx,
        &principal,
        "s1",
        &json!({
            "url": "https://example.com/posts/hello",
            "title": "Hello Post Duplicate"
        }),
        11,
    )
    .await
    .unwrap();
    assert_eq!(second["alreadyExists"], true);
    assert_eq!(second["nodeId"], node_id);
    tx.commit().await.unwrap();

    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spaces_nodes WHERE space_id='s1'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 1);
    let mut read_tx = pool.begin().await.unwrap();
    let view =
        crate::spaces::queries::knowledge_projection::load_node(&mut read_tx, "s1", &node_id)
            .await
            .unwrap();
    assert_eq!(view["sectionId"], section_id);
    assert_eq!(view["data"]["tags"], json!(["web", "reading"]));
}

#[tokio::test]
async fn move_nodes_to_space_transfers_nodes_into_target_space_and_section() {
    use crate::spaces::action_execution::node_actions::move_space;

    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','Source',1,1),('s2','space','Target',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut init_tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s1")
        .await
        .unwrap();
    structure::repository::initialize_empty_in_transaction(&mut init_tx, "s2")
        .await
        .unwrap();
    let principal = Principal {
        kind: PrincipalKind::ExternalAgent,
        id: "client-move".into(),
    };
    let target_sec = action_execution::structure_actions::create_section(
        &mut init_tx,
        &principal,
        "s2",
        &json!({"title": "Landed"}),
    )
    .await
    .unwrap();
    let target_section_id = target_sec["sectionId"].as_str().unwrap().to_owned();
    init_tx.commit().await.unwrap();

    let mut tx = db::begin_write(&pool).await.unwrap();
    let n1 = create::execute(
        &mut tx,
        None,
        &principal,
        None,
        "s1",
        &json!({"kind": "note", "title": "Mover", "content": "Carry me"}),
        None,
        5,
    )
    .await
    .unwrap();
    let node_id = n1["nodeId"].as_str().unwrap().to_owned();
    let moved = move_space::execute(
        &mut tx,
        &principal,
        "inv-move-1",
        "s1",
        &json!({
            "nodeIds": [&node_id],
            "targetSpaceId": "s2",
            "targetSectionId": target_section_id
        }),
        10,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();

    assert_eq!(moved["sourceSpaceId"], "s1");
    assert_eq!(moved["targetSpaceId"], "s2");
    assert_eq!(moved["movedNodeIds"], json!([node_id]));

    let space_of_node: String = sqlx::query_scalar("SELECT space_id FROM spaces_nodes WHERE id=$1")
        .bind(&node_id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(space_of_node, "s2");
    let mut read_tx = pool.begin().await.unwrap();
    let view =
        crate::spaces::queries::knowledge_projection::load_node(&mut read_tx, "s2", &node_id)
            .await
            .unwrap();
    assert_eq!(view["sectionId"], target_section_id);
}
