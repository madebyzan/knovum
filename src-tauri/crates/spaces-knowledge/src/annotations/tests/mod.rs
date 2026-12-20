use serde_json::json;

use super::{
    create_in_transaction, delete_in_transaction, list_for_node, update_in_transaction,
    AnnotationKind, AnnotationStyle, CreateNodeAnnotationRequest, DeleteNodeAnnotationRequest,
    InkPoint, InkStroke, UpdateNodeAnnotationRequest,
};
use knovum_spaces_db as db;

async fn setup_space() -> sqlx::SqlitePool {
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
    sqlx::query(
        "INSERT INTO spaces_nodes(id,space_id,kind,data,initial_x,initial_y,created_at,updated_at) \
         VALUES('pdf-1','s1','file','{\"kind\":\"file\",\"title\":\"Paper\",\"fileName\":\"paper.pdf\",\"assetPath\":\"/a/paper.pdf\",\"sourceRevision\":\"rev-pdf\"}',0,0,1,1),\
               ('xlsx-1','s1','file','{\"kind\":\"file\",\"title\":\"Budget\",\"fileName\":\"budget.xlsx\",\"assetPath\":\"/a/budget.xlsx\",\"sourceRevision\":\"rev-xlsx\"}',0,0,1,1),\
               ('note-1','s1','note','{\"kind\":\"note\",\"title\":\"Excerpt\",\"plainText\":\"Key takeaway\",\"tiptapContent\":{\"type\":\"doc\"}}',0,0,1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    pool
}

#[tokio::test]
async fn persists_pdf_and_sheet_annotations_promotion_and_cascade_semantics() {
    let pool = setup_space().await;

    // 1. PDF highlight + ink + Excel cell-range comment
    let mut tx = db::begin_write(&pool).await.unwrap();
    let pdf_highlight = create_in_transaction(
        &mut tx,
        &CreateNodeAnnotationRequest {
            id: "ann-pdf-1".into(),
            space_id: "s1".into(),
            node_id: "pdf-1".into(),
            source_revision: "rev-pdf".into(),
            kind: AnnotationKind::Highlight,
            locator: json!({
                "sourceRevision": "rev-pdf",
                "location": {"kind": "pdf", "page": 3, "rects": [{"x": 0.1, "y": 0.2, "width": 0.4, "height": 0.05}]}
            }),
            quote: "Core result".into(),
            body: "Check against Q3".into(),
            style: AnnotationStyle {
                color: Some("#f5c242".into()),
                stroke_width: None,
                ink_strokes: None,
            },
        },
        10,
    )
    .await
    .unwrap();
    assert_eq!(pdf_highlight.kind, AnnotationKind::Highlight);

    create_in_transaction(
        &mut tx,
        &CreateNodeAnnotationRequest {
            id: "ann-pdf-ink".into(),
            space_id: "s1".into(),
            node_id: "pdf-1".into(),
            source_revision: "rev-pdf".into(),
            kind: AnnotationKind::Ink,
            locator: json!({
                "sourceRevision": "rev-pdf",
                "location": {"kind": "pdf", "page": 3}
            }),
            quote: String::new(),
            body: String::new(),
            style: AnnotationStyle {
                color: Some("#d94848".into()),
                stroke_width: Some(2.5),
                ink_strokes: Some(vec![InkStroke {
                    points: vec![InkPoint { x: 0.1, y: 0.1 }, InkPoint { x: 0.25, y: 0.2 }],
                }]),
            },
        },
        11,
    )
    .await
    .unwrap();

    create_in_transaction(
        &mut tx,
        &CreateNodeAnnotationRequest {
            id: "ann-sheet-1".into(),
            space_id: "s1".into(),
            node_id: "xlsx-1".into(),
            source_revision: "rev-xlsx".into(),
            kind: AnnotationKind::Comment,
            locator: json!({
                "sourceRevision": "rev-xlsx",
                "location": {"kind": "sheet", "sheet": "Revenue", "range": "B4:D12"}
            }),
            quote: "142,000".into(),
            body: "Verify seasonality adjustment".into(),
            style: AnnotationStyle {
                color: Some("#3b82f6".into()),
                stroke_width: None,
                ink_strokes: None,
            },
        },
        12,
    )
    .await
    .unwrap();

    let updated = update_in_transaction(
        &mut tx,
        &UpdateNodeAnnotationRequest {
            space_id: "s1".into(),
            annotation_id: "ann-pdf-1".into(),
            body: Some("Verified against Q3".into()),
            style: None,
            promoted_node_id: Some(Some("note-1".into())),
        },
        15,
    )
    .await
    .unwrap();
    assert_eq!(updated.body, "Verified against Q3");
    assert_eq!(updated.promoted_node_id.as_deref(), Some("note-1"));
    tx.commit().await.unwrap();

    // 2. Deleting promoted node clears promoted_node_id via ON DELETE SET NULL without losing the annotation.
    sqlx::query("DELETE FROM spaces_nodes WHERE id='note-1'")
        .execute(&pool)
        .await
        .unwrap();
    let mut conn = pool.acquire().await.unwrap();
    let pdf_list = list_for_node(&mut conn, "s1", "pdf-1", None).await.unwrap();
    assert_eq!(pdf_list.len(), 2);
    assert_eq!(pdf_list[0].promoted_node_id, None);
    let sheet_list = list_for_node(&mut conn, "s1", "xlsx-1", None)
        .await
        .unwrap();
    assert_eq!(sheet_list.len(), 1);
    assert_eq!(sheet_list[0].locator["location"]["range"], "B4:D12");
    drop(conn);

    // 3. Explicit delete removes the sheet annotation; deleting source PDF cascades its annotations.
    let mut tx = db::begin_write(&pool).await.unwrap();
    delete_in_transaction(
        &mut tx,
        &DeleteNodeAnnotationRequest {
            space_id: "s1".into(),
            annotation_id: "ann-sheet-1".into(),
        },
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    sqlx::query("DELETE FROM spaces_nodes WHERE id='pdf-1'")
        .execute(&pool)
        .await
        .unwrap();
    let remaining: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spaces_node_annotations")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(remaining, 0);
}

#[tokio::test]
async fn rejects_invalid_annotation_locators_colors_and_ink_geometry() {
    let pool = setup_space().await;
    let mut tx = db::begin_write(&pool).await.unwrap();

    // Mismatched sourceRevision inside locator
    assert!(create_in_transaction(
        &mut tx,
        &CreateNodeAnnotationRequest {
            id: "bad-rev".into(),
            space_id: "s1".into(),
            node_id: "pdf-1".into(),
            source_revision: "rev-pdf".into(),
            kind: AnnotationKind::Highlight,
            locator: json!({"sourceRevision": "other", "location": {"kind": "pdf", "page": 1}}),
            quote: String::new(),
            body: String::new(),
            style: AnnotationStyle::default(),
        },
        10,
    )
    .await
    .is_err());

    // Invalid hex color
    assert!(create_in_transaction(
        &mut tx,
        &CreateNodeAnnotationRequest {
            id: "bad-color".into(),
            space_id: "s1".into(),
            node_id: "pdf-1".into(),
            source_revision: "rev-pdf".into(),
            kind: AnnotationKind::Highlight,
            locator: json!({"sourceRevision": "rev-pdf", "location": {"kind": "pdf", "page": 1}}),
            quote: String::new(),
            body: String::new(),
            style: AnnotationStyle {
                color: Some("yellow".into()),
                stroke_width: None,
                ink_strokes: None,
            },
        },
        10,
    )
    .await
    .is_err());

    // Out-of-range ink coordinate
    assert!(create_in_transaction(
        &mut tx,
        &CreateNodeAnnotationRequest {
            id: "bad-ink".into(),
            space_id: "s1".into(),
            node_id: "pdf-1".into(),
            source_revision: "rev-pdf".into(),
            kind: AnnotationKind::Ink,
            locator: json!({"sourceRevision": "rev-pdf", "location": {"kind": "pdf", "page": 1}}),
            quote: String::new(),
            body: String::new(),
            style: AnnotationStyle {
                color: Some("#d94848".into()),
                stroke_width: Some(2.0),
                ink_strokes: Some(vec![InkStroke {
                    points: vec![InkPoint { x: 0.1, y: 0.1 }, InkPoint { x: 1.5, y: 0.2 }],
                }]),
            },
        },
        10,
    )
    .await
    .is_err());

    // Aggregate ink point budget exceeded across many valid strokes
    let oversized_strokes = vec![
        InkStroke {
            points: vec![InkPoint { x: 0.1, y: 0.1 }; 500],
        };
        70
    ];
    assert!(create_in_transaction(
        &mut tx,
        &CreateNodeAnnotationRequest {
            id: "too-many-points".into(),
            space_id: "s1".into(),
            node_id: "pdf-1".into(),
            source_revision: "rev-pdf".into(),
            kind: AnnotationKind::Ink,
            locator: json!({"sourceRevision": "rev-pdf", "location": {"kind": "pdf", "page": 1}}),
            quote: String::new(),
            body: String::new(),
            style: AnnotationStyle {
                color: Some("#d94848".into()),
                stroke_width: Some(2.0),
                ink_strokes: Some(oversized_strokes),
            },
        },
        10,
    )
    .await
    .is_err());
}

#[test]
fn update_request_deserializes_omitted_null_and_present_promoted_node_id() {
    let omitted: UpdateNodeAnnotationRequest =
        serde_json::from_value(json!({"spaceId": "s1", "annotationId": "a1"})).unwrap();
    assert_eq!(omitted.promoted_node_id, None);

    let cleared: UpdateNodeAnnotationRequest = serde_json::from_value(
        json!({"spaceId": "s1", "annotationId": "a1", "promotedNodeId": null}),
    )
    .unwrap();
    assert_eq!(cleared.promoted_node_id, Some(None));

    let linked: UpdateNodeAnnotationRequest = serde_json::from_value(
        json!({"spaceId": "s1", "annotationId": "a1", "promotedNodeId": "note-1"}),
    )
    .unwrap();
    assert_eq!(linked.promoted_node_id, Some(Some("note-1".into())));
}
