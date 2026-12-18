mod actions;

pub(in crate::spaces) use super::insert::insert_many_in_transaction;

use serde_json::json;

use crate::spaces::{
    commands::nodes::contracts::{CreatedNodes, InsertNodesRequest},
    db, structure,
};

/// One node as the canvas asks for it, which is what every fixture that needs something on the
/// canvas is really building.
pub(in crate::spaces) fn insert_request(
    space_id: &str,
    mutation_id: &str,
    node_id: &str,
    kind: &str,
    data: serde_json::Value,
) -> InsertNodesRequest {
    serde_json::from_value(json!({
        "spaceId":space_id,"mutationId":mutation_id,"targetParentId":null,
        "nodes":[{"id":node_id,"kind":kind,"initialX":0,"initialY":0,"width":320,"height":180,
            "sizingMode":"content","sourceChunks":[],"data":data}]
    }))
    .expect("a node insertion request")
}

/// Inserts the node a fixture will derive from.
pub(in crate::spaces) async fn insert_source_in_transaction(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    space_id: &str,
    node_id: &str,
    kind: &str,
    data: serde_json::Value,
) -> Result<(), String> {
    let request = insert_request(space_id, &format!("{node_id}-create"), node_id, kind, data);
    insert_many_in_transaction(tx, request)
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// The plain text source a narration or a document is made from.
pub(in crate::spaces) fn source_note(title: &str) -> serde_json::Value {
    json!({"kind":"note","title":title,"plainText":"Hello",
        "tiptapContent":{"type":"doc","content":[{"type":"paragraph"}]}})
}

async fn initialized_space() -> sqlx::SqlitePool {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query("INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('space','space','Space',1,1)")
        .execute(&pool).await.unwrap();
    let mut tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut tx, "space")
        .await
        .unwrap();
    tx.commit().await.unwrap();
    pool
}

fn import(name: &str) -> InsertNodesRequest {
    insert_request(
        "space",
        name,
        name,
        "image",
        json!({"kind":"image","title":name,"assetPath":format!("/managed/{name}.png"),
            "fileName":format!("{name}.png")}),
    )
}

/// Dropping several files runs their imports in parallel. Each request is built from the Space the
/// user dropped onto, so none of them can know the revision its siblings commit.
#[tokio::test]
async fn parallel_imports_append_without_a_caller_revision() {
    let pool = initialized_space().await;
    let append = |request| {
        let pool = pool.clone();
        async move {
            let mut tx = db::begin_write(&pool).await.unwrap();
            let created = insert_many_in_transaction(&mut tx, request)
                .await
                .expect("import appends to the Space it is committed against");
            tx.commit().await.unwrap();
            created.edit_revision
        }
    };
    let (first, second, third) = tokio::join!(
        append(import("first")),
        append(import("second")),
        append(import("third"))
    );
    let mut applied = [first, second, third];
    applied.sort_unstable();
    assert_eq!(applied, [1, 2, 3]);
    let committed: Vec<String> =
        sqlx::query_scalar("SELECT id FROM spaces_nodes WHERE space_id='space' ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(committed, ["first", "second", "third"]);
    let (revision, structure_nodes): (i64, i64) = sqlx::query_as(
        "SELECT revision,(SELECT COUNT(*) FROM spaces_structure_nodes WHERE space_id='space' \
         AND deleted_at IS NULL) FROM spaces_edit_state WHERE space_id='space'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!((revision, structure_nodes), (3, 3));
}

async fn create_note(pool: &sqlx::SqlitePool) -> CreatedNodes {
    let mut tx = db::begin_write(pool).await.unwrap();
    let request = insert_request("space", "create-node", "note", "note", source_note("Idea"));
    let created = insert_many_in_transaction(&mut tx, request)
        .await
        .expect("a note is created");
    tx.commit().await.unwrap();
    created
}

/// The canvas shows a created node from the creation's answer instead of reloading the whole
/// Space, so the answer is the node exactly as stored, and a replay of the same mutation is
/// answered the same way rather than creating it twice.
#[tokio::test]
async fn a_creation_answers_with_the_nodes_it_stored() {
    let pool = initialized_space().await;

    let created = create_note(&pool).await;
    let replayed = create_note(&pool).await;

    let stored: String = sqlx::query_scalar("SELECT data FROM spaces_nodes WHERE id='note'")
        .fetch_one(&pool)
        .await
        .unwrap();
    let stored: serde_json::Value = serde_json::from_str(&stored).unwrap();
    assert_eq!(created.edit_revision, 1);
    assert_eq!(created.nodes.len(), 1);
    assert_eq!(
        (created.nodes[0].id.as_str(), &created.nodes[0].data),
        ("note", &stored)
    );
    assert_eq!(replayed.edit_revision, created.edit_revision);
    assert_eq!(replayed.nodes[0].data, stored);
}

#[tokio::test]
async fn user_edits_receive_a_rust_owned_revision() {
    let pool = sqlx::SqlitePool::connect("sqlite::memory:").await.unwrap();
    crate::spaces::db::migrate(&pool).await.unwrap();
    let mut tx = pool.begin().await.unwrap();
    let mut data = json!({"kind":"markdown","title":"Note","text":"Updated text","knowledgeRevision":"obsolete-ui-hash"});
    crate::spaces::knowledge::validation::normalize_node(&mut tx, "space", "markdown", &mut data)
        .await
        .unwrap();
    assert_eq!(
        data["knowledgeRevision"].as_str(),
        crate::spaces::knowledge::model::revision::authoritative(&data)
            .unwrap()
            .as_deref()
    );
    assert_ne!(data["knowledgeRevision"], "obsolete-ui-hash");
}

#[tokio::test]
async fn resetting_image_edits_replaces_every_reading_of_the_picture_through_the_node_update_pipeline(
) {
    use crate::spaces::{commands::nodes::contracts::NodeContentChange, enrichment::jobs};
    let pool = sqlx::SqlitePool::connect("sqlite::memory:").await.unwrap();
    crate::spaces::db::migrate(&pool).await.unwrap();
    let mut before = json!({
        "kind":"image", "title":"Picture", "sourceRevision":"asset-1",
        "assetPath":"/assets/picture.png", "fileName":"picture.png",
        "imageEdit":crate::images::quarter_turn_edit()
    });
    crate::spaces::knowledge::model::revision::apply(&mut before).unwrap();
    sqlx::query("INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('space','space','Space',1,1)")
        .execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) VALUES('node','space','image',0,0,$1,1,1)")
        .bind(before.to_string()).execute(&pool).await.unwrap();
    let mut tx = pool.begin().await.unwrap();
    jobs::intent::synchronize_for_node(&mut tx, "space", "node", &before, 1)
        .await
        .unwrap();
    let edited = jobs::revision::visual_revision(&before).unwrap().unwrap();
    let mut after = before.clone();
    after.as_object_mut().unwrap().remove("imageEdit");
    crate::spaces::knowledge::validation::normalize_node(&mut tx, "space", "image", &mut after)
        .await
        .unwrap();
    super::update_many_in_transaction(
        &mut tx,
        "space",
        &[NodeContentChange {
            id: "node".into(),
            expected_content: before,
            data: after.clone(),
            source_chunks: None,
        }],
        crate::spaces::knowledge::events::EventActor::new("human", None),
        2,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    let jobs_in = |status: &'static str| {
        let pool = pool.clone();
        async move {
            sqlx::query_as::<_, (String, String)>("SELECT job_type,source_revision FROM spaces_enrichment_jobs WHERE status=$1 ORDER BY job_type")
                .bind(status).fetch_all(&pool).await.unwrap()
        }
    };
    let reset = jobs::revision::visual_revision(&after).unwrap().unwrap();
    let readings = |revision: &str| {
        ["analyze_visual", "recognize_text"]
            .map(|job_type| (job_type.to_owned(), revision.to_owned()))
    };
    assert_eq!(jobs_in("cancelled").await, readings(&edited));
    assert_eq!(jobs_in("pending").await, readings(&reset));
}

#[tokio::test]
async fn optimistic_lock_matches_float_and_integer_json_numbers_after_js_roundtrip() {
    use crate::spaces::commands::nodes::contracts::NodeContentChange;
    let pool = sqlx::SqlitePool::connect("sqlite::memory:").await.unwrap();
    crate::spaces::db::migrate(&pool).await.unwrap();
    let mut stored = json!({
        "kind": "video",
        "title": "Clip",
        "assetPath": "/assets/clip.mp4",
        "fileName": "clip.mp4",
        "sourceRevision": "rev-1",
        "durationSeconds": 10,
        "mediaAnalysis": {
            "schemaVersion": 1,
            "sourceRevision": "rev-1",
            "durationMs": 10_000,
            "waveform": [0.0, 0.5, 1.0]
        }
    });
    crate::spaces::knowledge::model::revision::apply(&mut stored).unwrap();
    sqlx::query("INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('space','space','Space',1,1)")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) VALUES('node','space','video',0,0,$1,1,1)")
        .bind(stored.to_string())
        .execute(&pool)
        .await
        .unwrap();

    // JavaScript JSON.stringify strips `.0` from whole-number floats (`0.0` -> `0`, `1.0` -> `1`).
    let mut js_roundtripped = stored.clone();
    js_roundtripped["mediaAnalysis"]["waveform"] = json!([0, 0.5, 1]);
    let mut after = js_roundtripped.clone();
    after["title"] = json!("Clip Edited");

    let mut tx = pool.begin().await.unwrap();
    crate::spaces::knowledge::validation::normalize_node(&mut tx, "space", "video", &mut after)
        .await
        .unwrap();
    super::update_many_in_transaction(
        &mut tx,
        "space",
        &[NodeContentChange {
            id: "node".into(),
            expected_content: js_roundtripped,
            data: after.clone(),
            source_chunks: None,
        }],
        crate::spaces::knowledge::events::EventActor::new("human", None),
        2,
    )
    .await
    .expect("JS integer representation of 0.0/1.0 must match SQLite float JSON");

    // Genuine mismatch must still fail optimistic locking.
    let mut stale = after.clone();
    stale["title"] = json!("Different");
    let conflict = super::update_many_in_transaction(
        &mut tx,
        "space",
        &[NodeContentChange {
            id: "node".into(),
            expected_content: stale,
            data: after,
            source_chunks: None,
        }],
        crate::spaces::knowledge::events::EventActor::new("human", None),
        3,
    )
    .await;
    assert!(conflict.is_err());
    tx.commit().await.unwrap();
}
