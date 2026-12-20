use serde_json::json;
use sqlx::{
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
    SqlitePool,
};

use crate::spaces::knowledge::wikilinks::{extract, queries, sync};
use crate::spaces::{
    commands::relations::{create_relation_in_transaction, SpaceRelationInput},
    knowledge::{
        contracts::{RelationKind, RelationOrigin, RelationStatus},
        invalidation,
    },
};

async fn spaces_test_pool() -> SqlitePool {
    let options = SqliteConnectOptions::new()
        .in_memory(true)
        .foreign_keys(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await
        .expect("in-memory sqlite");
    crate::spaces::db::migrate(&pool)
        .await
        .expect("migrate spaces");
    pool
}

async fn seed_space_and_nodes(pool: &SqlitePool) {
    for stmt in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','Research',1,1)",
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('n-a','s1','markdown',0,0,'{\"kind\":\"markdown\",\"title\":\"Alpha\",\"text\":\"\"}',1,1)",
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('n-b','s1','markdown',0,0,'{\"kind\":\"markdown\",\"title\":\"Beta\",\"text\":\"\"}',1,1)",
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('n-c','s1','note',0,0,'{\"kind\":\"note\",\"title\":\"Gamma\",\"plainText\":\"\"}',1,1)",
    ] {
        sqlx::query(stmt).execute(pool).await.expect("seed");
    }
}

#[test]
fn extract_skips_code_and_formats_plain_context_snippets() {
    let markdown_data = json!({
        "kind": "markdown",
        "title": "Alpha",
        "text": "See [[Beta|the spec]] and `[[IgnoredCode]]`.\n```md\n[[IgnoredFence]]\n```\nAlso [[Future Note]]."
    });
    let extracted = extract::extract_from_payload("markdown", &markdown_data);
    assert_eq!(extracted.len(), 2);
    assert_eq!(extracted[0].target_title, "Beta");
    assert_eq!(extracted[0].alias.as_deref(), Some("the spec"));
    assert_eq!(
        extracted[0].context_snippet,
        "See the spec and `[[IgnoredCode]]`."
    );
    assert_eq!(extracted[1].target_title, "Future Note");
    assert_eq!(extracted[1].context_snippet, "Also Future Note.");

    let tiptap_data = json!({
        "kind": "note",
        "title": "Gamma",
        "tiptapContent": {
            "type": "doc",
            "content": [
                {
                    "type": "paragraph",
                    "content": [
                        { "type": "text", "text": "Linked to " },
                        {
                            "type": "wikiLink",
                            "attrs": { "targetNodeId": "n-b", "targetTitle": "Beta", "alias": "B" }
                        },
                        { "type": "text", "text": " here." }
                    ]
                },
                {
                    "type": "codeBlock",
                    "content": [
                        {
                            "type": "wikiLink",
                            "attrs": { "targetNodeId": "n-a", "targetTitle": "Alpha", "alias": null }
                        }
                    ]
                }
            ]
        }
    });
    let from_tiptap = extract::extract_from_payload("note", &tiptap_data);
    assert_eq!(from_tiptap.len(), 1);
    assert_eq!(from_tiptap[0].target_node_id.as_deref(), Some("n-b"));
    assert_eq!(from_tiptap[0].context_snippet, "Linked to B here.");
}

#[tokio::test]
async fn wikilink_sync_preserves_asserted_edges_handles_promotion_restore_and_backlinks() {
    let pool = spaces_test_pool().await;
    seed_space_and_nodes(&pool).await;

    // 1. Sync markdown node with 1 resolved (by title) + 1 unresolved link.
    let doc_a = json!({
        "kind": "markdown",
        "title": "Alpha",
        "text": "Review [[Beta|Spec B]] before writing [[Gamma]]."
    });
    let mut tx = pool.begin().await.unwrap();
    sync::sync_for_node(&mut tx, "s1", "n-a", "markdown", &doc_a, 10)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    // Derived wikilink relations exist for n-a -> n-b and n-a -> n-c.
    let relations = crate::spaces::knowledge::relations::store::list_in_transaction(
        &mut pool.begin().await.unwrap(),
        "s1",
    )
    .await
    .unwrap();
    assert_eq!(relations.len(), 2);
    assert!(relations
        .iter()
        .all(|r| r.origin == RelationOrigin::Wikilink));
    assert!(relations.iter().all(|r| r.kind == RelationKind::Reference));

    // Direct invalidation of a wikilink-derived relation is rejected.
    let mut tx = pool.begin().await.unwrap();
    assert!(
        invalidation::invalidate_relation(&mut tx, &relations[0].id, "human", None, 11)
            .await
            .is_err()
    );
    tx.rollback().await.unwrap();

    // 2. Promoting n-a -> n-b via manual create_relation replaces wikilink edge with asserted edge.
    let mut tx = pool.begin().await.unwrap();
    create_relation_in_transaction(
        &mut tx,
        &SpaceRelationInput {
            id: "rel-manual".into(),
            space_id: "s1".into(),
            source_id: "n-a".into(),
            target_id: "n-b".into(),
            kind: RelationKind::Reference,
            rationale: "Primary architecture reference".into(),
            status: RelationStatus::Active,
            confidence: Some(0.9),
        },
        "human",
        None,
        12,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();

    // Removing [[Beta]] from doc_a leaves asserted rel-manual intact, while deleting derived n-a -> n-c.
    let doc_a_edited = json!({
        "kind": "markdown",
        "title": "Alpha",
        "text": "Now only mentioning [[Uncreated Page]]."
    });
    let mut tx = pool.begin().await.unwrap();
    sync::sync_for_node(&mut tx, "s1", "n-a", "markdown", &doc_a_edited, 15)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    let after_edit = crate::spaces::knowledge::relations::store::list_in_transaction(
        &mut pool.begin().await.unwrap(),
        "s1",
    )
    .await
    .unwrap();
    assert_eq!(after_edit.len(), 1);
    assert_eq!(after_edit[0].id, "rel-manual");
    assert_eq!(after_edit[0].origin, RelationOrigin::Asserted);

    // 3. Re-add [[Beta]], revoke asserted rel-manual -> wikilink edge re-projects; restore rel-manual -> no collision!
    let mut tx = pool.begin().await.unwrap();
    sync::sync_for_node(&mut tx, "s1", "n-a", "markdown", &doc_a, 20)
        .await
        .unwrap();
    assert!(
        invalidation::invalidate_relation(&mut tx, "rel-manual", "human", None, 21)
            .await
            .unwrap()
    );
    tx.commit().await.unwrap();

    let reprojected = crate::spaces::knowledge::relations::store::list_in_transaction(
        &mut pool.begin().await.unwrap(),
        "s1",
    )
    .await
    .unwrap();
    assert!(reprojected.iter().any(|r| r.source_id == "n-a"
        && r.target_id == "n-b"
        && r.origin == RelationOrigin::Wikilink));

    let mut tx = pool.begin().await.unwrap();
    invalidation::restore_relation(&mut tx, "rel-manual", "human", None, 22)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    // 4. Unresolved mentions surface when a title is ambiguous (shared by 2+ nodes),
    // while unique titles resolve automatically even for tiptap notes with null targetNodeId.
    sqlx::query(
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('n-b2','s1','markdown',0,0,'{\"kind\":\"markdown\",\"title\":\"Beta\",\"text\":\"\"}',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let doc_c = json!({
        "kind": "note",
        "title": "Gamma",
        "tiptapContent": {
            "type": "doc",
            "content": [{
                "type": "paragraph",
                "content": [
                    { "type": "text", "text": "Waiting on " },
                    { "type": "wikiLink", "attrs": { "targetNodeId": null, "targetTitle": "Beta", "alias": null } }
                ]
            }]
        }
    });
    let mut tx = pool.begin().await.unwrap();
    sync::sync_for_node(&mut tx, "s1", "n-c", "note", &doc_c, 25)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    let proj = queries::load_node_wikilinks(&pool, "s1", "n-b")
        .await
        .unwrap();
    assert_eq!(proj.backlinks.len(), 1);
    assert_eq!(proj.backlinks[0].source_node_id, "n-a");
    assert_eq!(
        proj.backlinks[0].context_snippet,
        "Review Spec B before writing Gamma."
    );
    assert_eq!(proj.unresolved_mentions.len(), 1);
    assert_eq!(proj.unresolved_mentions[0].source_node_id, "n-c");
}

#[tokio::test]
async fn reconcile_resolves_forward_links_on_insert_and_markdown_restore() {
    let pool = spaces_test_pool().await;
    seed_space_and_nodes(&pool).await;

    let doc_a = json!({"kind":"markdown","title":"Alpha","text":"Pending [[Delta]]."});
    sqlx::query("UPDATE spaces_nodes SET data = ?1 WHERE id = 'n-a'")
        .bind(doc_a.to_string())
        .execute(&pool)
        .await
        .unwrap();
    let mut tx = pool.begin().await.unwrap();
    sync::sync_for_node(&mut tx, "s1", "n-a", "markdown", &doc_a, 10)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    // Inserting a new node titled "Delta" reconciles the unresolved link automatically.
    let mut tx = pool.begin().await.unwrap();
    sqlx::query(
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('n-d','s1','markdown',0,0,'{\"kind\":\"markdown\",\"title\":\"Delta\",\"text\":\"\"}',11,11)",
    )
    .execute(&mut *tx)
    .await
    .unwrap();
    sync::reconcile_unresolved_for_titles(&mut tx, "s1", &["Delta".into()], 12)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    let proj = queries::load_node_wikilinks(&pool, "s1", "n-d")
        .await
        .unwrap();
    assert_eq!(proj.backlinks.len(), 1);
    assert_eq!(proj.backlinks[0].source_node_id, "n-a");

    // Soft-deleting then restoring Delta re-binds the pure-Markdown incoming link.
    let mut tx = pool.begin().await.unwrap();
    sqlx::query("UPDATE spaces_nodes SET deleted_at = 13 WHERE id = 'n-d'")
        .execute(&mut *tx)
        .await
        .unwrap();
    sync::detach_deleted_nodes(&mut tx, "s1", &["n-d".into()])
        .await
        .unwrap();
    sqlx::query("UPDATE spaces_nodes SET deleted_at = NULL WHERE id = 'n-d'")
        .execute(&mut *tx)
        .await
        .unwrap();
    sync::restore_for_nodes(&mut tx, "s1", &["n-d".into()], 14)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    let restored = queries::load_node_wikilinks(&pool, "s1", "n-d")
        .await
        .unwrap();
    assert_eq!(restored.backlinks.len(), 1);
    assert_eq!(restored.backlinks[0].source_node_id, "n-a");
}

#[tokio::test]
async fn detach_and_transfer_preserve_invariants_regardless_of_order() {
    let pool = spaces_test_pool().await;
    seed_space_and_nodes(&pool).await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s2','space','Target',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();

    let mut tx = pool.begin().await.unwrap();
    let data_a = json!({"kind":"markdown","title":"Alpha","text":"See [[Beta]]."});
    sync::sync_for_node(&mut tx, "s1", "n-a", "markdown", &data_a, 10)
        .await
        .unwrap();

    // Transfer with target n-b BEFORE source n-a: intra-selection link must survive in s2.
    sqlx::query("UPDATE spaces_nodes SET space_id='s2' WHERE id IN ('n-a','n-b')")
        .execute(&mut *tx)
        .await
        .unwrap();
    sync::transfer_to_space(&mut tx, "s1", "s2", &["n-b".into(), "n-a".into()], 20)
        .await
        .unwrap();
    let target_in_s2: Option<String> = sqlx::query_scalar(
        "SELECT target_node_id FROM spaces_wikilinks WHERE space_id='s2' AND source_node_id='n-a'",
    )
    .fetch_one(&mut *tx)
    .await
    .unwrap();
    assert_eq!(target_in_s2.as_deref(), Some("n-b"));

    // Detaching deleted node must drop derived wikilink relation cleanly.
    sync::detach_deleted_nodes(&mut tx, "s2", &["n-b".into()])
        .await
        .unwrap();
    let remaining_rel: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_relations WHERE space_id='s2' AND origin='wikilink'",
    )
    .fetch_one(&mut *tx)
    .await
    .unwrap();
    assert_eq!(remaining_rel, 0);
    tx.commit().await.unwrap();
}

#[test]
fn parser_rejects_multi_pipe_and_nested_open_brackets() {
    let extracted = extract::extract_from_payload(
        "markdown",
        &json!({"kind":"markdown","title":"Doc","text":"Bad [[A|B|C]] and [[[Nested]]] and good [[Target|Alias]]."}),
    );
    assert_eq!(extracted.len(), 2);
    assert_eq!(extracted[0].target_title, "Nested");
    assert_eq!(extracted[1].target_title, "Target");
    assert_eq!(extracted[1].alias.as_deref(), Some("Alias"));
}
