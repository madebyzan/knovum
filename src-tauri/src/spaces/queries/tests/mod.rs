use sqlx::sqlite::SqlitePoolOptions;

#[tokio::test]
async fn damaged_coordinate_is_reported_instead_of_panicking_or_defaulting() {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("database");
    crate::spaces::db::migrate(&pool).await.expect("schema");
    sqlx::query("INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('space','space','Space',1,1)")
        .execute(&pool).await.expect("space");
    sqlx::query("INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) VALUES('node','space','image',0,0,$1,1,1)")
        .bind(r#"{"kind":"image","title":"Image"}"#)
        .execute(&pool).await.expect("node");
    sqlx::query("UPDATE spaces_nodes SET initial_x='damaged-coordinate' WHERE id='node'")
        .execute(&pool)
        .await
        .expect("simulate corrupted SQLite value");
    let mut tx = pool.begin().await.expect("read snapshot");
    let node_projection = super::nodes::list_in_transaction(&mut tx, "space").await;
    let error = node_projection
        .err()
        .expect("damaged value must fail explicitly");
    assert!(error.contains("initial_x"), "{error}");
}

#[tokio::test]
async fn session_projection_bundles_canvas_view_state_and_short_circuits_matching_revision() {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("database");
    crate::spaces::db::migrate(&pool).await.expect("schema");
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('space','space','Space',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");
    sqlx::query("INSERT INTO spaces_edit_state(space_id,revision,updated_at) VALUES('space',1,1)")
        .execute(&pool)
        .await
        .expect("edit state");
    sqlx::query(
        "INSERT INTO spaces_canvas_view_state(space_id,x,y,zoom,updated_at) VALUES('space',120.0,-45.0,0.85,10)",
    )
    .execute(&pool)
    .await
    .expect("canvas view state");

    let mut tx = pool.begin().await.expect("first read");
    let first = super::session::load_session_projection_in_transaction(&mut tx, "space", None)
        .await
        .expect("load projection");
    tx.commit().await.expect("commit first");
    let first_json = serde_json::to_value(&first).expect("serialize first");
    assert_eq!(first_json["status"], "loaded");
    assert_eq!(first_json["projection"]["canvasViewState"]["x"], 120.0);
    assert_eq!(first_json["projection"]["canvasViewState"]["zoom"], 0.85);
    let revision = first_json["projection"]["sessionRevision"]
        .as_str()
        .expect("session revision")
        .to_owned();

    let mut tx = pool.begin().await.expect("second read");
    let unchanged =
        super::session::load_session_projection_in_transaction(&mut tx, "space", Some(&revision))
            .await
            .expect("unchanged check");
    tx.commit().await.expect("commit second");
    let unchanged_json = serde_json::to_value(&unchanged).expect("serialize unchanged");
    assert_eq!(unchanged_json["status"], "unchanged");
    assert_eq!(unchanged_json["sessionRevision"], revision);

    sqlx::query(
        "INSERT INTO spaces_scenes(id,space_id,title,viewport_x,viewport_y,viewport_zoom,order_index,created_at,updated_at) \
         VALUES('scene-1','space','Scene 1',0.0,0.0,1.0,0,1,20)",
    )
    .execute(&pool)
    .await
    .expect("insert scene");

    let mut tx = pool.begin().await.expect("third read");
    let reloaded =
        super::session::load_session_projection_in_transaction(&mut tx, "space", Some(&revision))
            .await
            .expect("reloaded after insert");
    tx.commit().await.expect("commit third");
    let reloaded_json = serde_json::to_value(&reloaded).expect("serialize reloaded");
    assert_eq!(reloaded_json["status"], "loaded");
    let reloaded_revision = reloaded_json["projection"]["sessionRevision"]
        .as_str()
        .expect("reloaded revision")
        .to_owned();
    assert_ne!(reloaded_revision, revision);

    sqlx::query("UPDATE spaces_canvas_view_state SET x=240.0 WHERE space_id='space'")
        .execute(&pool)
        .await
        .expect("update view state");
    let mut tx = pool.begin().await.expect("fourth read");
    let view_unchanged = super::session::load_session_projection_in_transaction(
        &mut tx,
        "space",
        Some(&reloaded_revision),
    )
    .await
    .expect("view state update does not bust session revision");
    tx.commit().await.expect("commit fourth");
    let view_unchanged_json =
        serde_json::to_value(&view_unchanged).expect("serialize view unchanged");
    assert_eq!(view_unchanged_json["status"], "unchanged");
    assert_eq!(view_unchanged_json["sessionRevision"], reloaded_revision);

    let mut tx = pool.begin().await.expect("fifth read");
    let view_reloaded =
        super::session::load_session_projection_in_transaction(&mut tx, "space", None)
            .await
            .expect("fresh load returns updated view state");
    tx.commit().await.expect("commit fifth");
    let view_reloaded_json = serde_json::to_value(&view_reloaded).expect("serialize view reloaded");
    assert_eq!(view_reloaded_json["status"], "loaded");
    assert_eq!(
        view_reloaded_json["projection"]["canvasViewState"]["x"],
        240.0
    );

    let mut tx = pool.begin().await.expect("missing space read");
    let missing = super::session::load_session_projection_in_transaction(
        &mut tx,
        "missing-space",
        Some("v3:0:0:0:0:0:0:0:0:0:0:0:0:0"),
    )
    .await;
    assert!(
        missing.is_err(),
        "missing Space must fail instead of returning Unchanged"
    );
}
