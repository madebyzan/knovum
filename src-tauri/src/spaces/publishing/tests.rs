use std::{collections::BTreeSet, fs};

use super::contracts::{
    PublishAssetKind, PublishDeliveryChannel, PublishDispatchPayload, PublishDispatchStatus,
    PublishFailureCategory, PublishFieldDiagnostic, PublishFieldStatus, PublishPostMode,
    PublishRecord, PublishRecordSource, StagedPublishAsset,
};
use super::delivery::dispatch::compute_content_hash;
use super::media::assets::escape_html_text;
use super::media::prep::check_mp4_faststart;
use super::platform::SocialPlatformId;
use super::queue::hub::PublishDispatchHub;
use super::records::repository::{self, PublishReportUpdate};
use super::requests::{
    EmbeddedPublishBrowserAction, EmbeddedPublishBrowserUserAgent, ListPublishRecordsRequest,
    PublishCoverAspect,
};
use super::sources::bundle;
use super::sources::markdown_assets::decode_local_asset_url;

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
        scheduled_at: None,
        post_mode: None,
        asset_ids: vec![],
    }
}

#[tokio::test]
async fn repository_persists_diagnostics_and_filters_publish_history() {
    let pool = migrated_pool().await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");

    let payload = sample_payload();
    let hash = compute_content_hash(SocialPlatformId::WechatOfficial, &payload, &[]);
    let record = PublishRecord {
        id: "pub-1".into(),
        space_id: "s1".into(),
        space_title: None,
        platform_id: SocialPlatformId::WechatOfficial,
        delivery_channel: PublishDeliveryChannel::BrowserExtension,
        status: PublishDispatchStatus::Queued,
        failure_category: None,
        diagnostics: vec![],
        screenshot_path: None,
        content_hash: hash,
        scheduled_at: None,
        payload,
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
            source_updated_at: None,
            has_source_drift: false,
        }],
        latest_metrics: None,
        has_source_drift: false,
        created_at: 100,
        updated_at: 100,
        published_at: None,
    };

    repository::insert_record(&pool, &record)
        .await
        .expect("insert");

    let diagnostics = vec![PublishFieldDiagnostic {
        field: "title".into(),
        status: PublishFieldStatus::Verified,
        expected_summary: Some("32 chars".into()),
        actual_summary: Some("32 chars".into()),
        message: None,
    }];
    let reported = repository::update_report(
        &pool,
        "s1",
        "pub-1",
        PublishReportUpdate {
            status: PublishDispatchStatus::PartialFilled,
            failure_category: Some(PublishFailureCategory::EditorRejected),
            diagnostics: &diagnostics,
            screenshot_path: Some("/tmp/shot.jpg"),
            external_url: None,
            error_message: Some("Body check failed"),
            now: 200,
        },
    )
    .await
    .expect("report");
    assert_eq!(reported.status, PublishDispatchStatus::PartialFilled);
    assert_eq!(
        reported.failure_category,
        Some(PublishFailureCategory::EditorRejected)
    );
    assert_eq!(reported.diagnostics.len(), 1);
    assert_eq!(reported.screenshot_path.as_deref(), Some("/tmp/shot.jpg"));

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
            space_id: Some("s1".into()),
            node_id: Some("node-a".into()),
            platform_id: Some(SocialPlatformId::WechatOfficial),
            limit: Some(10),
        },
    )
    .await
    .expect("list by node");
    assert_eq!(by_node.len(), 1);
    assert_eq!(by_node[0].sources[0].node_id, "node-a");
    assert_eq!(by_node[0].space_title.as_deref(), Some("S1"));

    repository::delete_record(&pool, "s1", "pub-1")
        .await
        .expect("delete");
    let remaining = repository::list_records(
        &pool,
        &ListPublishRecordsRequest {
            space_id: Some("s1".into()),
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

    let nodes =
        bundle::collect_from_pool(&pool, None, "s1", &["n1".into(), "n2".into(), "n3".into()])
            .await
            .expect("collect");
    assert_eq!(nodes.len(), 3);
    assert_eq!(nodes[0].own_text, "Own synthesis from real note");
    assert!(nodes[1].quoted_excerpts[0].contains("Quoted key finding"));
    assert_eq!(nodes[2].title, "demo_launch");
    assert_eq!(nodes[2].assets.len(), 1);
    assert_eq!(nodes[2].assets[0].kind, PublishAssetKind::Video);

    let err = bundle::collect_from_pool(&pool, None, "s1", &["secret".into()])
        .await
        .expect_err("credentials must never be publishable");
    assert!(err.contains("Credential"));
}

#[tokio::test]
async fn dispatch_hub_enforces_active_lock_space_scope_and_removal() {
    let hub = PublishDispatchHub::default();
    assert!(!hub.snapshot(1000).connected);
    hub.record_heartbeat("Chrome Companion", Some("2.0.0"), 1000);
    assert!(hub.snapshot(2000).connected);
    assert!(!hub.snapshot(60_000).connected);

    let base = crate::foundation::clock::unix_time_millis().unwrap();
    let payload = sample_payload();
    hub.register_job(super::queue::job::RegisterJobInput {
        record_id: "pub-42".into(),
        space_id: "s1".into(),
        platform_id: SocialPlatformId::Xiaohongshu,
        payload,
        approved_assets: &[StagedPublishAsset {
            asset_id: "card-1".into(),
            file_name: "card-1.png".into(),
            mime_type: "image/png".into(),
            width: Some(1080),
            height: Some(1440),
            duration_seconds: None,
            thumbnail_path: None,
            faststart_ok: None,
            byte_size: 4096,
            asset_path: "/tmp/card-1.png".into(),
            kind: PublishAssetKind::RenderedCard,
        }],
        created_at: base,
        enqueue_for_extension: true,
    });

    assert!(hub.is_job_active("pub-42"));
    assert!(hub
        .supersede_or_reject_active("s1", SocialPlatformId::Xiaohongshu, base + 1_000)
        .is_err());
    assert_eq!(
        hub.resolve_job_asset("pub-42", "card-1"),
        Some(("/tmp/card-1.png".into(), "image/png".into()))
    );

    // A client scoped to another space must not claim s1's pending job.
    let other_space = BTreeSet::from(["s2".to_owned()]);
    let (denied_claim, _) = hub.wait_for_pending(0, Some(&other_space)).await;
    assert!(denied_claim.is_empty());
    assert_eq!(hub.snapshot(base + 1_000).pending_job_count, 1);

    let (claimed, metrics_claimed) = hub.wait_for_pending(10, None).await;
    assert_eq!(claimed.len(), 1);
    assert_eq!(claimed[0].record_id, "pub-42");
    assert!(metrics_claimed.is_empty());

    // After the 3-second debounce, re-clicking supersedes the stuck job instead of deadlocking.
    let superseded = hub
        .supersede_or_reject_active("s1", SocialPlatformId::Xiaohongshu, base + 4_000)
        .expect("supersedes stale job after debounce");
    assert_eq!(superseded, vec!["pub-42".to_owned()]);
    assert!(!hub.is_job_active("pub-42"));

    // Deleting a queued job removes it from both active jobs and pending_ids.
    hub.register_job(super::queue::job::RegisterJobInput {
        record_id: "pub-99".into(),
        space_id: "s1".into(),
        platform_id: SocialPlatformId::X,
        payload: sample_payload(),
        approved_assets: &[],
        created_at: base + 5_000,
        enqueue_for_extension: true,
    });
    assert_eq!(hub.snapshot(base + 5_000).pending_job_count, 1);
    hub.remove_job("pub-99");
    assert!(!hub.is_job_active("pub-99"));
    assert_eq!(hub.snapshot(base + 5_000).pending_job_count, 0);

    // Stale non-terminal jobs expire automatically after PUBLISH_JOB_TTL_MS.
    hub.register_job(super::queue::job::RegisterJobInput {
        record_id: "pub-stale".into(),
        space_id: "s1".into(),
        platform_id: SocialPlatformId::Juejin,
        payload: sample_payload(),
        approved_assets: &[],
        created_at: base + 10_000,
        enqueue_for_extension: true,
    });
    assert!(hub.is_job_active("pub-stale"));
    let after_ttl = base + 10_000 + super::queue::hub::PUBLISH_JOB_TTL_MS + 1;
    assert_eq!(hub.snapshot(after_ttl).pending_job_count, 0);
    assert!(!hub.is_job_active("pub-stale"));
}

#[test]
fn publish_external_url_allows_only_credential_free_http_and_https() {
    assert_eq!(super::requests::validate_external_url(None).unwrap(), None);
    assert_eq!(
        super::requests::validate_external_url(Some("   ")).unwrap(),
        None
    );
    assert_eq!(
        super::requests::validate_external_url(Some("https://x.com/user/status/123")).unwrap(),
        Some("https://x.com/user/status/123".to_owned())
    );
    for invalid in [
        "javascript:alert(1)",
        "file:///etc/passwd",
        "data:text/html,<script>alert(1)</script>",
        "https://user:pass@x.com/post",
        "not-a-url",
    ] {
        assert!(
            super::requests::validate_external_url(Some(invalid)).is_err(),
            "{invalid} must be rejected"
        );
    }
}

#[test]
fn managed_chrome_runner_event_deserializes_ndjson_protocol() {
    let report_json = r#"{"type":"report","report":{"status":"ready_to_publish","failureCategory":null,"diagnostics":[{"field":"title","status":"verified","expectedSummary":null,"actualSummary":"12 chars","message":null}],"screenshotBase64":"abc","stepMessage":"done","externalUrl":null,"errorMessage":null}}"#;
    let parsed: super::delivery::managed_chrome::RunnerEvent =
        serde_json::from_str(report_json).expect("report event parses");
    assert!(matches!(
        parsed,
        super::delivery::managed_chrome::RunnerEvent::Report { .. }
    ));

    let cb_json = r#"{"type":"clipboard_write","id":"cb-1","html":"<p>hi</p>","plain_text":"hi"}"#;
    let cb: super::delivery::managed_chrome::RunnerEvent =
        serde_json::from_str(cb_json).expect("clipboard_write parses");
    assert!(matches!(
        cb,
        super::delivery::managed_chrome::RunnerEvent::ClipboardWrite { .. }
    ));
}

#[test]
fn domain_enums_preserve_exact_wire_strings_and_html_title_escapes() {
    assert_eq!(
        serde_json::from_str::<PublishCoverAspect>("\"2.35:1\"").unwrap(),
        PublishCoverAspect::WechatBanner
    );
    assert_eq!(
        serde_json::from_str::<PublishCoverAspect>("\"16:9\"").unwrap(),
        PublishCoverAspect::Widescreen
    );
    assert_eq!(
        serde_json::from_str::<PublishCoverAspect>("\"4:3\"").unwrap(),
        PublishCoverAspect::Standard
    );
    assert_eq!(
        serde_json::from_str::<PublishCoverAspect>("\"3:4\"").unwrap(),
        PublishCoverAspect::Portrait
    );
    assert_eq!(
        serde_json::from_str::<EmbeddedPublishBrowserAction>("\"back\"").unwrap(),
        EmbeddedPublishBrowserAction::Back
    );
    assert_eq!(
        serde_json::from_str::<EmbeddedPublishBrowserAction>("\"forward\"").unwrap(),
        EmbeddedPublishBrowserAction::Forward
    );
    assert_eq!(
        serde_json::from_str::<EmbeddedPublishBrowserAction>("\"reload\"").unwrap(),
        EmbeddedPublishBrowserAction::Reload
    );
    assert_eq!(
        serde_json::from_str::<EmbeddedPublishBrowserAction>("\"stop\"").unwrap(),
        EmbeddedPublishBrowserAction::Stop
    );
    assert_eq!(
        serde_json::from_str::<EmbeddedPublishBrowserUserAgent>("\"desktop\"").unwrap(),
        EmbeddedPublishBrowserUserAgent::Desktop
    );
    assert_eq!(
        serde_json::from_str::<EmbeddedPublishBrowserUserAgent>("\"mobile\"").unwrap(),
        EmbeddedPublishBrowserUserAgent::Mobile
    );
    assert_eq!(
        serde_json::from_str::<PublishPostMode>("\"article\"").unwrap(),
        PublishPostMode::Article
    );
    assert_eq!(
        serde_json::from_str::<PublishPostMode>("\"post\"").unwrap(),
        PublishPostMode::Post
    );
    assert_eq!(
        escape_html_text("A <script>&\"'"),
        "A &lt;script&gt;&amp;&quot;&#39;"
    );
    #[cfg(not(target_os = "windows"))]
    assert_eq!(
        decode_local_asset_url("file:///tmp/my%20image.png"),
        Some(std::path::PathBuf::from("/tmp/my image.png"))
    );
    #[cfg(target_os = "windows")]
    assert_eq!(
        decode_local_asset_url("file:///C:/tmp/my%20image.png"),
        Some(std::path::PathBuf::from(r"C:\tmp\my image.png"))
    );
}

#[tokio::test]
async fn metrics_repository_persists_deltas_backfills_urls_and_tracks_node_drift() {
    use super::metrics::contracts::CollectedRecordMetricsItem;
    use super::metrics::node_summaries::list_space_node_summaries;
    use super::metrics::repository::persist_collected_metrics;

    let pool = migrated_pool().await;
    for stmt in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','Research',1,1)",
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('n1','s1','markdown',0,0,'{"kind":"markdown","title":"Essay"}',100,100)"#,
    ] {
        sqlx::query(stmt).execute(&pool).await.expect("fixture");
    }

    let payload = sample_payload();
    let record = PublishRecord {
        id: "pub-m1".into(),
        space_id: "s1".into(),
        space_title: None,
        platform_id: SocialPlatformId::Juejin,
        delivery_channel: PublishDeliveryChannel::BrowserExtension,
        status: PublishDispatchStatus::ReadyToPublish,
        failure_category: None,
        diagnostics: vec![],
        screenshot_path: None,
        content_hash: "abc".into(),
        scheduled_at: None,
        payload,
        external_url: None,
        error_message: None,
        sources: vec![PublishRecordSource {
            node_id: "n1".into(),
            sort_order: 0,
            source_kind: "markdown".into(),
            source_title: "Essay".into(),
            included_evidence: false,
            included_assets: true,
            included_citations: true,
            source_updated_at: None,
            has_source_drift: false,
        }],
        latest_metrics: None,
        has_source_drift: false,
        created_at: 100,
        updated_at: 100,
        published_at: None,
    };
    repository::insert_record(&pool, &record)
        .await
        .expect("insert");

    // Day 1 metrics + automatic URL backfill promotes ready_to_publish -> published
    let day1 = 1_766_600_000_000i64;
    let outcome1 = persist_collected_metrics(
        &pool,
        &[CollectedRecordMetricsItem {
            record_id: "pub-m1".into(),
            external_url: Some("https://juejin.cn/post/12345".into()),
            published_at: Some(day1),
            views: Some(120),
            likes: Some(10),
            comments: Some(2),
            favorites: Some(5),
            shares: Some(1),
            extra: serde_json::json!({}),
        }],
        day1,
    )
    .await
    .expect("day1 persist");
    assert_eq!(outcome1.updated_records, 1);
    assert_eq!(outcome1.backfilled_urls, 1);

    // Day 2 metrics produce positive deltas
    let day2 = day1 + 86_400_000;
    persist_collected_metrics(
        &pool,
        &[CollectedRecordMetricsItem {
            record_id: "pub-m1".into(),
            external_url: Some("https://juejin.cn/post/12345".into()),
            published_at: None,
            views: Some(320),
            likes: Some(28),
            comments: Some(4),
            favorites: Some(9),
            shares: Some(2),
            extra: serde_json::json!({}),
        }],
        day2,
    )
    .await
    .expect("day2 persist");

    // Edit source node after publish -> triggers content drift
    sqlx::query("UPDATE spaces_nodes SET updated_at = 500 WHERE id = 'n1'")
        .execute(&pool)
        .await
        .expect("update node");

    let all_records = repository::list_records(
        &pool,
        &ListPublishRecordsRequest {
            space_id: None,
            node_id: None,
            platform_id: None,
            limit: Some(10),
        },
    )
    .await
    .expect("cross-space list");
    assert_eq!(all_records.len(), 1);
    assert_eq!(all_records[0].status, PublishDispatchStatus::Published);
    assert_eq!(
        all_records[0].external_url.as_deref(),
        Some("https://juejin.cn/post/12345")
    );
    assert!(all_records[0].has_source_drift);
    let m = all_records[0].latest_metrics.as_ref().expect("metrics");
    assert_eq!(m.views, Some(320));
    assert_eq!(m.views_delta, Some(200));
    assert_eq!(m.likes_delta, Some(18));

    let summaries = list_space_node_summaries(&pool, "s1")
        .await
        .expect("summaries");
    assert_eq!(summaries.len(), 1);
    assert_eq!(summaries[0].node_id, "n1");
    assert_eq!(summaries[0].published_count, 1);
    assert_eq!(summaries[0].total_views, 320);
    assert_eq!(summaries[0].total_engagement, 43);
    assert!(summaries[0].has_source_drift);
    assert_eq!(summaries[0].platforms, vec![SocialPlatformId::Juejin]);
}

#[test]
fn mp4_faststart_detector_distinguishes_moov_and_mdat_order() {
    let dir = std::env::temp_dir().join(format!("knovum-fs-{}", uuid::Uuid::new_v4().simple()));
    fs::create_dir_all(&dir).expect("mkdir");
    let ok_path = dir.join("ok.mp4");
    let bad_path = dir.join("bad.mp4");
    let mut ok_bytes = vec![0u8; 24];
    ok_bytes[3] = 8;
    ok_bytes[4..8].copy_from_slice(b"ftyp");
    ok_bytes[11] = 8;
    ok_bytes[12..16].copy_from_slice(b"moov");
    fs::write(&ok_path, ok_bytes).expect("write ok");

    let mut bad_bytes = vec![0u8; 24];
    bad_bytes[3] = 8;
    bad_bytes[4..8].copy_from_slice(b"ftyp");
    bad_bytes[11] = 8;
    bad_bytes[12..16].copy_from_slice(b"mdat");
    fs::write(&bad_path, bad_bytes).expect("write bad");

    assert_eq!(check_mp4_faststart(&ok_path), Some(true));
    assert_eq!(check_mp4_faststart(&bad_path), Some(false));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn awaiting_watcher_backoff_progresses_smoothly_to_five_minutes() {
    use super::delivery::awaiting_watcher::next_poll_delay_secs;
    assert_eq!(next_poll_delay_secs(0), 45);
    assert_eq!(next_poll_delay_secs(1), 90);
    assert_eq!(next_poll_delay_secs(2), 180);
    assert_eq!(next_poll_delay_secs(3), 300);
    assert_eq!(next_poll_delay_secs(20), 300);
}

#[tokio::test]
async fn awaiting_targets_and_metrics_backfill_promote_status_and_report_changes() {
    use std::collections::HashSet;

    use super::contracts::{PublishDeliveryChannel, PublishDispatchStatus, PublishRecord};
    use super::metrics::contracts::CollectedRecordMetricsItem;
    use super::metrics::repository::persist_collected_metrics;
    use super::metrics::sync::filter_items_to_targets;
    use super::metrics::targets::{next_scheduled_awaiting_at, select_awaiting_targets};
    use super::platform::SocialPlatformId;
    use super::records::repository;

    let pool = migrated_pool().await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");
    let space_id = "s1".to_owned();
    let now = 1_700_000_100_000i64;
    let record = PublishRecord {
        id: "pub-awaiting-1".into(),
        space_id: space_id.clone(),
        space_title: None,
        platform_id: SocialPlatformId::Juejin,
        delivery_channel: PublishDeliveryChannel::BrowserExtension,
        status: PublishDispatchStatus::ReadyToPublish,
        failure_category: None,
        diagnostics: Vec::new(),
        screenshot_path: None,
        content_hash: "hash-1".into(),
        scheduled_at: None,
        payload: sample_payload(),
        external_url: None,
        error_message: None,
        sources: Vec::new(),
        latest_metrics: None,
        has_source_drift: false,
        created_at: now - 10_000,
        updated_at: now - 5_000,
        published_at: None,
    };
    repository::insert_record(&pool, &record)
        .await
        .expect("insert");

    assert_eq!(
        repository::find_record_report_context(&pool, &record.id)
            .await
            .expect("find context"),
        Some((
            space_id.clone(),
            PublishDeliveryChannel::BrowserExtension,
            PublishDispatchStatus::ReadyToPublish,
        ))
    );

    let awaiting = select_awaiting_targets(&pool, now - 60_000, now)
        .await
        .expect("select awaiting");
    assert_eq!(awaiting.len(), 1);
    assert_eq!(awaiting[0].0, PublishDeliveryChannel::BrowserExtension);
    assert_eq!(awaiting[0].1.record_id, record.id);

    let allowed = HashSet::from([record.id.clone()]);
    let filtered = filter_items_to_targets(
        vec![
            CollectedRecordMetricsItem {
                record_id: record.id.clone(),
                external_url: Some("https://juejin.cn/post/7481928374651234567".into()),
                published_at: Some(now),
                views: Some(12),
                likes: Some(1),
                comments: None,
                favorites: None,
                shares: None,
                extra: serde_json::json!({}),
            },
            CollectedRecordMetricsItem {
                record_id: "pub-other-space".into(),
                external_url: Some("https://juejin.cn/post/999".into()),
                published_at: Some(now),
                views: Some(99),
                likes: None,
                comments: None,
                favorites: None,
                shares: None,
                extra: serde_json::json!({}),
            },
        ],
        &allowed,
    );
    assert_eq!(filtered.len(), 1);

    let outcome = persist_collected_metrics(&pool, &filtered, now)
        .await
        .expect("persist metrics");

    assert_eq!(outcome.backfilled_urls, 1);
    assert_eq!(outcome.changed_records.len(), 1);
    assert_eq!(outcome.changed_records[0].space_id, space_id);
    assert_eq!(outcome.changed_records[0].record_id, record.id);
    assert_eq!(
        outcome.changed_records[0].status,
        PublishDispatchStatus::Published
    );

    let noop = persist_collected_metrics(
        &pool,
        &[CollectedRecordMetricsItem {
            record_id: record.id.clone(),
            external_url: Some("https://juejin.cn/post/7481928374651234567".into()),
            published_at: None,
            views: None,
            likes: None,
            comments: None,
            favorites: None,
            shares: None,
            extra: serde_json::json!({}),
        }],
        now + 5_000,
    )
    .await
    .expect("noop persist");
    assert_eq!(noop.updated_records, 0);
    assert!(noop.changed_records.is_empty());

    let after = select_awaiting_targets(&pool, now - 60_000, now)
        .await
        .expect("select after");
    assert!(after.is_empty());

    let scheduled_due = PublishRecord {
        id: "pub-scheduled-due".into(),
        status: PublishDispatchStatus::Scheduled,
        scheduled_at: Some(now - 10_000),
        created_at: now - 5 * 60 * 60 * 1000,
        updated_at: now - 5 * 60 * 60 * 1000,
        ..record.clone()
    };
    let scheduled_future = PublishRecord {
        id: "pub-scheduled-future".into(),
        status: PublishDispatchStatus::Scheduled,
        scheduled_at: Some(now + 120_000),
        created_at: now - 10_000,
        updated_at: now - 10_000,
        ..record
    };
    repository::insert_record(&pool, &scheduled_due)
        .await
        .expect("insert due");
    repository::insert_record(&pool, &scheduled_future)
        .await
        .expect("insert future");

    let due = select_awaiting_targets(&pool, now - 60_000, now)
        .await
        .expect("select due");
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].1.record_id, "pub-scheduled-due");
    assert_eq!(
        next_scheduled_awaiting_at(&pool, now)
            .await
            .expect("next scheduled"),
        Some(now + 120_000)
    );
}

#[test]
fn resolve_sync_match_text_uses_platform_posted_text() {
    use super::metrics::targets::resolve_sync_match_text;

    let x_thread_json = serde_json::json!({
        "postMode": "post",
        "plainText": "正文第一行\n正文第二行",
        "threadItems": [{ "id": "1", "text": "🔥\n#AI\nTL;DR\n这里才是真正有辨识度的推文核心正文内容", "assetIds": [] }]
    })
    .to_string();
    assert_eq!(
        resolve_sync_match_text(SocialPlatformId::X, "旧标题", &x_thread_json),
        "TL;DR 这里才是真正有辨识度的推文核心正文内容"
    );

    let x_article_json = serde_json::json!({
        "postMode": "article",
        "plainText": null,
        "threadItems": null,
        "title": "X 长文标题"
    })
    .to_string();
    assert_eq!(
        resolve_sync_match_text(SocialPlatformId::X, "", &x_article_json),
        "X 长文标题"
    );

    let ig_json = serde_json::json!({
        "plainText": "这是一段超过二十四个字的完整小红书或者IG配文首行内容\n#design",
        "threadItems": null
    })
    .to_string();
    assert_eq!(
        resolve_sync_match_text(SocialPlatformId::Instagram, "草稿名", &ig_json),
        "这是一段超过二十四个字的完整小红书或者IG配文首行内容"
    );
    assert_eq!(
        resolve_sync_match_text(SocialPlatformId::Juejin, "掘金标题", ""),
        "掘金标题"
    );
}

#[tokio::test]
async fn wechat_channels_promotes_without_url_and_zero_view_scheduled_stays_scheduled() {
    use super::metrics::contracts::CollectedRecordMetricsItem;
    use super::metrics::repository::persist_collected_metrics;
    use super::metrics::targets::select_awaiting_targets;

    let pool = migrated_pool().await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('space-1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");
    let now = 1_750_000_000_000i64;
    let mut payload = sample_payload();
    payload.title = "视频号演示标题".into();

    let channels_rec = PublishRecord {
        id: "pub-channels-1".into(),
        space_id: "space-1".into(),
        space_title: None,
        platform_id: SocialPlatformId::WechatChannels,
        delivery_channel: PublishDeliveryChannel::BrowserExtension,
        status: PublishDispatchStatus::ReadyToPublish,
        failure_category: None,
        diagnostics: vec![],
        screenshot_path: None,
        content_hash: "hash-c".into(),
        scheduled_at: None,
        payload: payload.clone(),
        external_url: None,
        error_message: None,
        sources: vec![],
        latest_metrics: None,
        has_source_drift: false,
        created_at: now - 5_000,
        updated_at: now - 5_000,
        published_at: None,
    };
    let future_sched = PublishRecord {
        id: "pub-future-sched".into(),
        platform_id: SocialPlatformId::Youtube,
        status: PublishDispatchStatus::Scheduled,
        scheduled_at: Some(now + 3_600_000),
        ..channels_rec.clone()
    };
    repository::insert_record(&pool, &channels_rec)
        .await
        .expect("insert channels");
    repository::insert_record(&pool, &future_sched)
        .await
        .expect("insert future sched");

    let outcome = persist_collected_metrics(
        &pool,
        &[
            CollectedRecordMetricsItem {
                record_id: channels_rec.id.clone(),
                external_url: None,
                published_at: None,
                views: Some(12),
                likes: Some(1),
                comments: Some(0),
                favorites: None,
                shares: Some(0),
                extra: serde_json::json!({}),
            },
            CollectedRecordMetricsItem {
                record_id: future_sched.id.clone(),
                external_url: Some("https://www.youtube.com/watch?v=abc12345678".into()),
                published_at: None,
                views: Some(0),
                likes: Some(0),
                comments: Some(0),
                favorites: None,
                shares: None,
                extra: serde_json::json!({}),
            },
        ],
        now,
    )
    .await
    .expect("persist");

    assert_eq!(outcome.updated_records, 2);
    let updated_channels = repository::get_record(&pool, "space-1", &channels_rec.id)
        .await
        .expect("get channels")
        .expect("exists");
    assert_eq!(updated_channels.status, PublishDispatchStatus::Published);
    assert!(updated_channels.published_at.is_some());

    // Published wechat_channels must NOT stay in awaiting_targets for URL backfill.
    let awaiting = select_awaiting_targets(&pool, now - 60_000, now)
        .await
        .expect("awaiting");
    assert!(awaiting.iter().all(|(_, t)| t.record_id != channels_rec.id));

    // Future scheduled video with 0 views stays Scheduled!
    let updated_sched = repository::get_record(&pool, "space-1", &future_sched.id)
        .await
        .expect("get sched")
        .expect("exists");
    assert_eq!(updated_sched.status, PublishDispatchStatus::Scheduled);
}

#[tokio::test]
async fn source_bundle_extracts_all_node_kinds_and_resolves_portals() {
    let pool = migrated_pool().await;
    for stmt in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
        "INSERT INTO spaces_object_types(id,space_id,name,icon,description,fields,system,created_at,updated_at) VALUES('ot-1','s1','Project','box','','[]',0,1,1)",
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('web-1','s1','website',0,0,'{"kind":"website","title":"Spec","url":"https://example.com/spec","websiteSections":[{"heading":"Arch","text":"Real schema section"}]}',1,1)"#,
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('img-1','s1','image',10,0,'{"kind":"image","title":"arch.png","assetPath":"/tmp/arch.png","sourceRevision":"rev-1","comments":[{"text":"Key diagram"}],"visualKnowledge":{"description":"System flow","detectedText":"API -> R2","tags":["architecture"]},"textRecognition":{"status":"ready"}}',1,1)"#,
        r#"INSERT INTO spaces_knowledge_chunks(id,space_id,node_id,origin,kind,source_revision,text,locator,metadata,created_at,updated_at)
           VALUES('c-img','s1','img-1','media','image_description','rev-1','OCR extracted diagram text','{}','{}',1,1)"#,
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('vid-1','s1','video',20,0,'{"kind":"video","title":"demo.mp4","assetPath":"/tmp/demo.mp4","previewPath":"/tmp/poster.png","origin":{"url":"https://youtu.be/abc"},"mediaKnowledge":{"insights":{"summary":"Shows Stitch UI flow","chapters":[{"title":"Intro","summary":"Setup"}]},"transcript":{"segments":[{"text":"Hello"},{"text":"world"}]}}}',1,1)"#,
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('code-1','s1','code',30,0,'{"kind":"code","title":"main.rs","previewLanguage":"rust","previewText":"fn main() {}"}',1,1)"#,
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('folder-1','s1','folder',40,0,'{"kind":"folder","title":"docs","entries":[{"path":"README.md"},{"path":"SPEC.md"}]}',1,1)"#,
        r#"INSERT INTO spaces_nodes(id,space_id,kind,object_type_id,initial_x,initial_y,data,created_at,updated_at)
           VALUES('obj-1','s1','object','ot-1',50,0,'{"kind":"object","objectTypeId":"ot-1","title":"Project X","summary":"Core spec","status":"active","properties":{"owner":"Zane","priority":1}}',1,1)"#,
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('portal-1','s1','portal',60,0,'{"kind":"portal","title":"Link to Obj","targetNodeId":"obj-1"}',1,1)"#,
    ] {
        sqlx::query(stmt).execute(&pool).await.expect("fixture");
    }

    let nodes = bundle::collect_from_pool(
        &pool,
        None,
        "s1",
        &[
            "web-1".into(),
            "img-1".into(),
            "vid-1".into(),
            "code-1".into(),
            "folder-1".into(),
            "obj-1".into(),
            "portal-1".into(),
        ],
    )
    .await
    .expect("collect all kinds");

    assert_eq!(nodes.len(), 7);
    assert!(nodes[0].quoted_excerpts[0].contains("Real schema section"));
    assert_eq!(nodes[1].own_text, "Key diagram");
    assert!(nodes[1]
        .quoted_excerpts
        .iter()
        .any(|q| q.contains("System flow")));
    assert!(nodes[1]
        .quoted_excerpts
        .iter()
        .any(|q| q.contains("OCR extracted diagram text")));
    assert!(nodes[2]
        .quoted_excerpts
        .iter()
        .any(|q| q.contains("Shows Stitch UI flow")));
    assert!(nodes[2]
        .quoted_excerpts
        .iter()
        .any(|q| q.contains("Hello world")));
    assert_eq!(
        nodes[2].citations[0].url.as_deref(),
        Some("https://youtu.be/abc")
    );
    assert_eq!(
        nodes[2].assets[0].thumbnail_path.as_deref(),
        Some("/tmp/poster.png")
    );
    assert!(nodes[3].quoted_excerpts[0].contains("```rust\nfn main() {}\n```"));
    assert!(nodes[4].quoted_excerpts[0].contains("- README.md"));
    assert!(nodes[5].own_text.contains("Core spec"));
    assert!(nodes[5].own_text.contains("owner: Zane"));
    assert_eq!(nodes[6].node_id, "portal-1");
    assert!(nodes[6].own_text.contains("Core spec"));
}

#[test]
fn publish_records_feed_aggregates_metrics_enforces_space_scope_and_resolves_titles() {
    use std::collections::BTreeSet;

    use super::contracts::{
        PublishDeliveryChannel, PublishDispatchPayload, PublishDispatchStatus,
        PublishMetricsSnapshot, PublishRecord,
    };
    use super::records::projection::build_publish_records_feed;

    let make_record =
        |id: &str,
         space_id: &str,
         platform_id: SocialPlatformId,
         status: PublishDispatchStatus,
         title: &str,
         plain_text: &str,
         metrics: Option<PublishMetricsSnapshot>| PublishRecord {
            id: id.into(),
            space_id: space_id.into(),
            space_title: Some(format!("Space {space_id}")),
            platform_id,
            delivery_channel: PublishDeliveryChannel::BrowserExtension,
            status,
            failure_category: None,
            diagnostics: Vec::new(),
            screenshot_path: None,
            content_hash: format!("hash-{id}"),
            scheduled_at: None,
            payload: PublishDispatchPayload {
                title: title.into(),
                subtitle: None,
                digest: None,
                body_markdown: String::new(),
                body_html: String::new(),
                plain_text: plain_text.into(),
                thread_items: Vec::new(),
                tags: Vec::new(),
                citations: Vec::new(),
                theme_id: None,
                cover_asset_id: None,
                subreddit: None,
                scheduled_at: None,
                post_mode: None,
                asset_ids: Vec::new(),
            },
            external_url: Some(format!("https://example.com/{id}")),
            error_message: None,
            sources: Vec::new(),
            latest_metrics: metrics,
            has_source_drift: false,
            created_at: 100,
            updated_at: 200,
            published_at: Some(200),
        };

    let records = vec![
        make_record(
            "r1",
            "s-allowed",
            SocialPlatformId::Juejin,
            PublishDispatchStatus::Published,
            "Specification-Driven Development",
            "",
            Some(PublishMetricsSnapshot {
                views: Some(12),
                likes: Some(3),
                comments: Some(2),
                favorites: Some(1),
                shares: Some(0),
                views_delta: Some(9),
                likes_delta: Some(2),
                collected_at: 5_000,
            }),
        ),
        make_record(
            "r2",
            "s-allowed",
            SocialPlatformId::X,
            PublishDispatchStatus::Published,
            "",
            "First line of untitled X thread\nSecond line",
            Some(PublishMetricsSnapshot {
                views: Some(100),
                likes: Some(10),
                comments: None,
                favorites: None,
                shares: Some(4),
                views_delta: Some(20),
                likes_delta: None,
                collected_at: 8_000,
            }),
        ),
        make_record(
            "r3",
            "s-denied",
            SocialPlatformId::X,
            PublishDispatchStatus::Published,
            "Secret space post",
            "",
            Some(PublishMetricsSnapshot {
                views: Some(999),
                likes: Some(99),
                comments: None,
                favorites: None,
                shares: None,
                views_delta: None,
                likes_delta: None,
                collected_at: 9_000,
            }),
        ),
        make_record(
            "r4",
            "s-allowed",
            SocialPlatformId::Zhihu,
            PublishDispatchStatus::Cancelled,
            "Cancelled draft",
            "",
            None,
        ),
    ];

    let allowed: BTreeSet<String> = ["s-allowed".to_owned()].into_iter().collect();
    let feed = build_publish_records_feed(records, Some(&allowed), 1);

    assert_eq!(feed.overview.total_count, 2);
    assert_eq!(feed.overview.published_count, 2);
    assert_eq!(feed.overview.total_views, 112);
    assert_eq!(feed.overview.views_delta, 29);
    assert_eq!(feed.overview.total_engagement, 20);
    assert_eq!(feed.overview.last_synced_at, Some(8_000));
    assert_eq!(feed.records.len(), 1);
    assert_eq!(feed.records[0].record_id, "r1");
    assert_eq!(feed.records[0].title, "Specification-Driven Development");

    let full_feed = build_publish_records_feed(
        vec![make_record(
            "r2",
            "s-allowed",
            SocialPlatformId::X,
            PublishDispatchStatus::Published,
            "",
            "First line of untitled X thread\nSecond line",
            None,
        )],
        None,
        10,
    );
    assert_eq!(
        full_feed.records[0].title,
        "First line of untitled X thread"
    );
}
