use super::{
    contracts::{
        PublishAssetKind, PublishDeliveryChannel, PublishDispatchPayload, PublishDispatchStatus,
        PublishRecord, PublishRecordSource, SocialPlatformId, StagedPublishAsset,
    },
    dispatch_queue::PublishDispatchHub,
    repository,
    requests::ListPublishRecordsRequest,
    source_bundle,
};

async fn migrated_pool() -> sqlx::SqlitePool {
    let pool = sqlx::SqlitePool::connect("sqlite::memory:")
        .await
        .expect("in-memory sqlite");
    crate::spaces::db::migrate(&pool).await.expect("migrate");
    pool
}

fn sample_payload() -> PublishDispatchPayload {
    PublishDispatchPayload {
        title: "Local-First Knowledge Publishing".into(),
        subtitle: Some("Turn notes into platform-ready posts".into()),
        digest: Some("A practical look at putting local notes to work.".into()),
        body_markdown: "## Key Idea\n\nKeep provenance intact.".into(),
        body_html: "<section><h2>Key Idea</h2><p>Keep provenance intact.</p></section>".into(),
        plain_text: "Key Idea\n\nKeep provenance intact.".into(),
        thread_items: vec![],
        tags: vec!["knovum".into(), "knowledge".into()],
        citations: vec![],
        theme_id: Some("editorial-minimal".into()),
        cover_asset_id: None,
        subreddit: None,
        asset_ids: vec![],
    }
}

#[tokio::test]
async fn repository_persists_and_filters_publish_history_by_node_and_platform() {
    let pool = migrated_pool().await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");

    let record = PublishRecord {
        id: "pub-1".into(),
        space_id: "s1".into(),
        platform_id: SocialPlatformId::WechatOfficial,
        delivery_channel: PublishDeliveryChannel::BrowserExtension,
        status: PublishDispatchStatus::Queued,
        payload: sample_payload(),
        external_url: None,
        error_message: None,
        sources: vec![PublishRecordSource {
            node_id: "node-a".into(),
            sort_order: 0,
            source_kind: "note".into(),
            source_title: "Research Note".into(),
            included_evidence: false,
            included_assets: true,
            included_citations: true,
        }],
        created_at: 100,
        updated_at: 100,
        published_at: None,
    };

    repository::insert_record(&pool, &record)
        .await
        .expect("insert");

    let updated = repository::update_status(
        &pool,
        "s1",
        "pub-1",
        PublishDispatchStatus::Published,
        Some("https://mp.weixin.qq.com/s/example"),
        None,
        250,
    )
    .await
    .expect("update");
    assert_eq!(updated.status, PublishDispatchStatus::Published);
    assert_eq!(
        updated.external_url.as_deref(),
        Some("https://mp.weixin.qq.com/s/example")
    );
    assert_eq!(updated.published_at, Some(250));

    let by_node = repository::list_records(
        &pool,
        &ListPublishRecordsRequest {
            space_id: "s1".into(),
            node_id: Some("node-a".into()),
            platform_id: Some(SocialPlatformId::WechatOfficial),
            limit: Some(10),
        },
    )
    .await
    .expect("list by node");
    assert_eq!(by_node.len(), 1);
    assert_eq!(by_node[0].sources[0].node_id, "node-a");

    repository::delete_record(&pool, "s1", "pub-1")
        .await
        .expect("delete");
    let remaining = repository::list_records(
        &pool,
        &ListPublishRecordsRequest {
            space_id: "s1".into(),
            node_id: None,
            platform_id: None,
            limit: None,
        },
    )
    .await
    .expect("list empty");
    assert!(remaining.is_empty());
}

#[tokio::test]
async fn source_bundle_collects_ordered_nodes_and_rejects_credentials() {
    let pool = migrated_pool().await;
    for stmt in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('n1','s1','note',0,0,'{"kind":"note","title":"My Take","plainText":"Own synthesis from real note"}',1,1)"#,
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('n2','s1','website',10,0,'{"kind":"website","title":"Source Essay","url":"https://example.com/essay","sections":[{"heading":"Core","text":"Quoted key finding"}]}',1,1)"#,
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('n3','s1','video',15,0,'{"kind":"video","title":"demo_launch.mp4","fileName":"demo_launch.mp4","assetPath":"/tmp/demo_launch.mp4","previewPath":"/tmp/demo_poster.png","intrinsicWidth":1920,"intrinsicHeight":1080,"mediaAnalysis":{"durationMs":79361}}',1,1)"#,
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('secret','s1','credential',20,0,'{"kind":"credential","title":"API Key"}',1,1)"#,
        "INSERT INTO spaces_relations(id,space_id,source_id,target_id,kind,created_at,updated_at) VALUES('r1','s1','n1','n2','supports',1,1)",
    ] {
        sqlx::query(stmt).execute(&pool).await.expect("fixture");
    }

    let nodes = source_bundle::collect_from_pool(
        &pool,
        None,
        "s1",
        &["n1".into(), "n2".into(), "n3".into()],
    )
    .await
    .expect("collect");
    assert_eq!(nodes.len(), 3);
    assert_eq!(nodes[0].own_text, "Own synthesis from real note");
    assert!(nodes[1].quoted_excerpts[0].contains("Quoted key finding"));
    assert_eq!(nodes[2].title, "demo_launch");
    assert_eq!(nodes[2].assets.len(), 1);
    assert_eq!(nodes[2].assets[0].kind, PublishAssetKind::Video);
    assert_eq!(nodes[2].assets[0].mime_type, "video/mp4");
    assert_eq!(nodes[2].assets[0].duration_seconds, Some(79));
    assert_eq!(
        nodes[2].assets[0].thumbnail_path.as_deref(),
        Some("/tmp/demo_poster.png")
    );

    let err = source_bundle::collect_from_pool(&pool, None, "s1", &["secret".into()])
        .await
        .expect_err("credentials must never be publishable");
    assert!(err.contains("Credential"));
}

#[tokio::test]
async fn dispatch_hub_isolates_job_assets_and_tracks_companion_heartbeat() {
    let hub = PublishDispatchHub::default();
    assert!(!hub.snapshot(1000).connected);
    hub.record_heartbeat("Chrome Companion", Some("1.0.0"), 1000);
    assert!(hub.snapshot(2000).connected);
    assert!(!hub.snapshot(60_000).connected);

    hub.enqueue(
        "pub-42".into(),
        "s1".into(),
        SocialPlatformId::Xiaohongshu,
        sample_payload(),
        &[StagedPublishAsset {
            asset_id: "card-1".into(),
            file_name: "card-1.png".into(),
            mime_type: "image/png".into(),
            width: Some(1080),
            height: Some(1440),
            duration_seconds: None,
            thumbnail_path: None,
            byte_size: 4096,
            asset_path: "/tmp/card-1.png".into(),
            kind: PublishAssetKind::RenderedCard,
        }],
        1000,
    );

    assert_eq!(
        hub.resolve_job_asset("pub-42", "card-1"),
        Some(("/tmp/card-1.png".into(), "image/png".into()))
    );
    assert_eq!(hub.resolve_job_asset("pub-42", "other"), None);
    let claimed = hub.wait_for_pending(10).await;
    assert_eq!(claimed.len(), 1);
    assert_eq!(claimed[0].record_id, "pub-42");
    assert!(hub.claim_pending().is_empty());
}

#[tokio::test]
async fn repository_skips_retired_platform_rows_without_failing() {
    let pool = migrated_pool().await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");

    sqlx::query(
        "INSERT INTO spaces_publish_records (
            id, space_id, platform_id, delivery_channel, status,
            title, digest, body_markdown, body_html, payload_json,
            created_at, updated_at
         ) VALUES ('old-1','s1','medium','browser_extension','draft','','','','','{}',10,10)",
    )
    .execute(&pool)
    .await
    .expect("retired row");

    let rows = repository::list_records(
        &pool,
        &ListPublishRecordsRequest {
            space_id: "s1".into(),
            node_id: None,
            platform_id: None,
            limit: Some(20),
        },
    )
    .await
    .expect("list records ignores retired platform");
    assert!(rows.is_empty());
}
