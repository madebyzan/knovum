mod oauth;

use std::{
    sync::{Arc, RwLock},
    time::Duration,
};

use axum::http::header;
use serde_json::{json, Value};
use sqlx::{sqlite::SqlitePoolOptions, SqlitePool};
use tokio::net::TcpListener;

use super::{
    audit::{self, AuditEvent},
    companion_approval::CompanionApprovalStore,
    contracts::{
        CreateGatewayClientRequest, CreatePairingChallengeRequest, GatewayAccessLevel,
        GatewayAuditOperation, GatewayAuditOutcome, GatewayClientSurface,
        UpdateGatewayClientRequest, UpdateGatewaySettingsRequest,
    },
    credentials, database,
    http_state::GatewayHttpState,
    mcp_pool::McpServicePool,
    oauth::flow::OAuthFlowStore,
    pairing::PairingStore,
    server::build_router,
};
use crate::foundation::local_http::{RateLimitConfig, RateLimiter, LOOPBACK_HOST};

async fn test_pool() -> SqlitePool {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("in-memory sqlite");
    sqlx::migrate!("src/local_gateway/migrations")
        .run(&pool)
        .await
        .expect("run local_gateway migrations");
    pool
}

#[test]
fn pairing_store_handles_validation_normalization_expiry_single_use_and_lockout() {
    let store = PairingStore::default();
    // Empty space scope rejected upfront before challenge creation.
    assert_eq!(
        store
            .create(
                CreatePairingChallengeRequest {
                    label: "Invalid Scope".into(),
                    access_level: GatewayAccessLevel::Capture,
                    allowed_space_ids: Some(vec![]),
                },
                1_000,
            )
            .unwrap_err(),
        "gateway-space-scope-cannot-be-empty"
    );

    let challenge = store
        .create(
            CreatePairingChallengeRequest {
                label: "Chrome Companion".into(),
                access_level: GatewayAccessLevel::Capture,
                allowed_space_ids: Some(vec!["space-1".into()]),
            },
            1_000,
        )
        .expect("create challenge");
    assert_eq!(challenge.code.len(), 9);
    assert!(store.current(1_000).is_some());

    let lowercase = challenge.code.replace('-', "").to_ascii_lowercase();
    let consumed = store.consume(&lowercase, 2_000).expect("consume challenge");
    assert_eq!(consumed.label, "Chrome Companion");
    assert_eq!(
        store.consume(&lowercase, 2_001).unwrap_err(),
        "pairing-challenge-unavailable"
    );

    let expiring = store
        .create(
            CreatePairingChallengeRequest {
                label: "Expiring".into(),
                access_level: GatewayAccessLevel::ReadOnly,
                allowed_space_ids: None,
            },
            10_000,
        )
        .expect("create expiring");
    assert_eq!(
        store
            .consume(&expiring.code, expiring.expires_at + 1)
            .unwrap_err(),
        "pairing-challenge-expired"
    );

    let locked = store
        .create(
            CreatePairingChallengeRequest {
                label: "Lockout".into(),
                access_level: GatewayAccessLevel::Capture,
                allowed_space_ids: None,
            },
            20_000,
        )
        .expect("create locked");
    for _ in 0..4 {
        assert_eq!(
            store.consume("WRONG-CODE", 20_500).unwrap_err(),
            "pairing-code-invalid"
        );
    }
    assert_eq!(
        store.consume("WRONG-CODE", 20_600).unwrap_err(),
        "pairing-challenge-locked"
    );
    assert_eq!(
        store.consume(&locked.code, 20_700).unwrap_err(),
        "pairing-challenge-unavailable"
    );
}

#[tokio::test]
async fn credentials_lifecycle_enforces_surface_isolation_rotation_and_audit() {
    let pool = test_pool().await;
    let issued = credentials::create_client(
        &pool,
        CreateGatewayClientRequest {
            name: "Cursor IDE".into(),
            surface: GatewayClientSurface::ExternalMcp,
            access_level: GatewayAccessLevel::ReadWrite,
            allowed_space_ids: Some(vec!["space-a".into()]),
        },
    )
    .await
    .expect("create mcp client");
    assert!(issued.token.starts_with("knv_gw_"));

    let authed =
        credentials::authenticate_token(&pool, &issued.token, GatewayClientSurface::ExternalMcp)
            .await
            .expect("authenticate mcp token");
    assert_eq!(authed.id, issued.client.id);
    assert_eq!(
        credentials::authenticate_token(&pool, &issued.token, GatewayClientSurface::LocalBridge)
            .await
            .unwrap_err(),
        "gateway-client-surface-mismatch"
    );

    credentials::update_client(
        &pool,
        UpdateGatewayClientRequest {
            client_id: issued.client.id.clone(),
            name: "Cursor IDE".into(),
            access_level: GatewayAccessLevel::ReadOnly,
            allowed_space_ids: None,
            enabled: false,
        },
    )
    .await
    .expect("disable client");
    assert_eq!(
        credentials::authenticate_token(&pool, &issued.token, GatewayClientSurface::ExternalMcp)
            .await
            .unwrap_err(),
        "gateway-client-disabled"
    );

    credentials::update_client(
        &pool,
        UpdateGatewayClientRequest {
            client_id: issued.client.id.clone(),
            name: "Cursor IDE".into(),
            access_level: GatewayAccessLevel::ReadWrite,
            allowed_space_ids: None,
            enabled: true,
        },
    )
    .await
    .expect("re-enable client");
    let rotated = credentials::rotate_token(&pool, &issued.client.id)
        .await
        .expect("rotate token");
    assert_ne!(rotated.token, issued.token);
    assert!(credentials::authenticate_token(
        &pool,
        &issued.token,
        GatewayClientSurface::ExternalMcp
    )
    .await
    .is_err());
    assert!(credentials::authenticate_token(
        &pool,
        &rotated.token,
        GatewayClientSurface::ExternalMcp
    )
    .await
    .is_ok());

    audit::record_audit(
        &pool,
        None,
        AuditEvent {
            client_id: Some(&issued.client.id),
            client_name: "Cursor IDE",
            surface: GatewayClientSurface::ExternalMcp,
            operation: GatewayAuditOperation::McpRpc,
            space_id: Some("space-a"),
            outcome: GatewayAuditOutcome::Ok,
            summary: Some("tools/call:search_nodes (200)"),
        },
    )
    .await;
    audit::record_audit(
        &pool,
        None,
        AuditEvent {
            client_id: Some(&issued.client.id),
            client_name: "Browser Companion",
            surface: GatewayClientSurface::LocalBridge,
            operation: GatewayAuditOperation::Capture,
            space_id: Some("space-a"),
            outcome: GatewayAuditOutcome::Deduplicated,
            summary: Some("Existing Article"),
        },
    )
    .await;
    let logs = audit::list_audit_log(&pool, 20).await.expect("list logs");
    assert_eq!(logs.len(), 2);
    assert!(logs
        .iter()
        .any(|entry| entry.outcome == GatewayAuditOutcome::Deduplicated));
    audit::clear_audit_log(&pool).await.expect("clear logs");
    assert!(audit::list_audit_log(&pool, 20)
        .await
        .expect("empty logs")
        .is_empty());

    assert!(database::save_settings(
        &pool,
        &UpdateGatewaySettingsRequest {
            enabled: true,
            port: 80,
            allowed_extension_ids: vec![],
        }
    )
    .await
    .is_err());
    let saved = database::save_settings(
        &pool,
        &UpdateGatewaySettingsRequest {
            enabled: true,
            port: 47821,
            allowed_extension_ids: vec![" ext-abc ".into(), "EXT-ABC".into()],
        },
    )
    .await
    .expect("save settings");
    assert_eq!(saved.allowed_extension_ids, vec!["ext-abc"]);
}

#[tokio::test]
async fn gateway_http_enforces_preflight_origins_host_pairing_and_surface_separation() {
    let pool = test_pool().await;
    let pairing = PairingStore::default();
    let listener = TcpListener::bind((LOOPBACK_HOST, 0)).await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let state = Arc::new(GatewayHttpState {
        app: None,
        pool: pool.clone(),
        pairing: pairing.clone(),
        companion_approval: CompanionApprovalStore::default(),
        oauth_flow: OAuthFlowStore::default(),
        expected_host: format!("{LOOPBACK_HOST}:{port}"),
        allowed_extension_ids: Arc::new(RwLock::new(vec!["knovumext123".into()])),
        version: "0.4.1".into(),
        mcp_pool: McpServicePool::default(),
        mcp_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 60,
            window: Duration::from_secs(60),
        }),
        bridge_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 60,
            window: Duration::from_secs(60),
        }),
        pair_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 10,
            window: Duration::from_secs(60),
        }),
        auth_fail_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 20,
            window: Duration::from_secs(60),
        }),
        oauth_register_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 20,
            window: Duration::from_secs(60),
        }),
        oauth_token_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 30,
            window: Duration::from_secs(60),
        }),
    });
    let router = build_router(state);
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });

    let base = format!("http://{LOOPBACK_HOST}:{port}");
    let client = reqwest::Client::builder().no_proxy().build().unwrap();

    // 1. CORS OPTIONS preflight works on real static Bridge endpoints (204 + PNA header) and rejects web origins.
    let good_preflight = client
        .request(reqwest::Method::OPTIONS, format!("{base}/api/v1/captures"))
        .header(header::ORIGIN, "chrome-extension://knovumext123")
        .send()
        .await
        .unwrap();
    assert_eq!(good_preflight.status(), reqwest::StatusCode::NO_CONTENT);
    assert_eq!(
        good_preflight
            .headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .and_then(|v| v.to_str().ok()),
        Some("chrome-extension://knovumext123")
    );
    assert_eq!(
        good_preflight
            .headers()
            .get("access-control-allow-private-network")
            .and_then(|v| v.to_str().ok()),
        Some("true")
    );

    let bad_preflight = client
        .request(reqwest::Method::OPTIONS, format!("{base}/api/v1/captures"))
        .header(header::ORIGIN, "https://attacker.example")
        .send()
        .await
        .unwrap();
    assert_eq!(bad_preflight.status(), reqwest::StatusCode::FORBIDDEN);

    // 2. Web origin rejected on health; allowlisted extension gets CORS headers; bad Host rejected.
    let bad_origin = client
        .get(format!("{base}/api/v1/health"))
        .header(header::ORIGIN, "https://attacker.example")
        .send()
        .await
        .unwrap();
    assert_eq!(bad_origin.status(), reqwest::StatusCode::FORBIDDEN);

    let good_ext = client
        .get(format!("{base}/api/v1/health"))
        .header(header::ORIGIN, "chrome-extension://knovumext123")
        .send()
        .await
        .unwrap();
    assert_eq!(good_ext.status(), reqwest::StatusCode::OK);

    let bad_host = client
        .get(format!("{base}/api/v1/health"))
        .header(header::HOST, format!("evil.local:{port}"))
        .send()
        .await
        .unwrap();
    assert_eq!(bad_host.status(), reqwest::StatusCode::FORBIDDEN);

    // 3. Pairing challenge -> exchange -> authenticated /api/v1/status -> ReadOnly capture denied -> /mcp denied.
    let now = crate::foundation::clock::unix_time_millis().unwrap();
    let challenge = pairing
        .create(
            CreatePairingChallengeRequest {
                label: "Browser Companion".into(),
                access_level: GatewayAccessLevel::ReadOnly,
                allowed_space_ids: None,
            },
            now,
        )
        .unwrap();
    let paired = client
        .post(format!("{base}/api/v1/pair"))
        .header(header::ORIGIN, "chrome-extension://knovumext123")
        .json(&json!({ "code": challenge.code }))
        .send()
        .await
        .unwrap();
    assert_eq!(paired.status(), reqwest::StatusCode::CREATED);
    let paired_body: Value = paired.json().await.unwrap();
    let bridge_token = paired_body["token"].as_str().unwrap().to_owned();

    let status = client
        .get(format!("{base}/api/v1/status"))
        .header(header::AUTHORIZATION, format!("Bearer {bridge_token}"))
        .send()
        .await
        .unwrap();
    assert_eq!(status.status(), reqwest::StatusCode::OK);
    let status_body: Value = status.json().await.unwrap();
    assert_eq!(status_body["client"]["name"], "Browser Companion");

    let forbidden_capture = client
        .post(format!("{base}/api/v1/captures"))
        .header(header::AUTHORIZATION, format!("Bearer {bridge_token}"))
        .json(&json!({ "content": { "type": "note", "text": "hello" } }))
        .send()
        .await
        .unwrap();
    assert_eq!(forbidden_capture.status(), reqwest::StatusCode::FORBIDDEN);

    // /api/v1/matches is retired (404 Not Found); /api/v1/search & /api/v1/spaces/{id}/structure are routed.
    let retired_matches = client
        .post(format!("{base}/api/v1/matches"))
        .header(header::AUTHORIZATION, format!("Bearer {bridge_token}"))
        .json(&json!({ "query": "test" }))
        .send()
        .await
        .unwrap();
    assert_eq!(retired_matches.status(), reqwest::StatusCode::NOT_FOUND);

    let search_route = client
        .post(format!("{base}/api/v1/search"))
        .header(header::AUTHORIZATION, format!("Bearer {bridge_token}"))
        .json(&json!({ "query": "test" }))
        .send()
        .await
        .unwrap();
    // No Tauri AppHandle in unit fixture -> 503 proves auth + JSON parsing + routing succeeded.
    assert_eq!(
        search_route.status(),
        reqwest::StatusCode::SERVICE_UNAVAILABLE
    );

    let structure_route = client
        .get(format!("{base}/api/v1/spaces/space-a/structure"))
        .header(header::AUTHORIZATION, format!("Bearer {bridge_token}"))
        .send()
        .await
        .unwrap();
    assert_eq!(
        structure_route.status(),
        reqwest::StatusCode::SERVICE_UNAVAILABLE
    );

    let mcp_with_origin = client
        .post(format!("{base}/mcp"))
        .header(header::ORIGIN, "chrome-extension://knovumext123")
        .header(header::AUTHORIZATION, format!("Bearer {bridge_token}"))
        .send()
        .await
        .unwrap();
    assert_eq!(mcp_with_origin.status(), reqwest::StatusCode::FORBIDDEN);

    let mcp_wrong_surface = client
        .post(format!("{base}/mcp"))
        .header(header::AUTHORIZATION, format!("Bearer {bridge_token}"))
        .send()
        .await
        .unwrap();
    assert_eq!(
        mcp_wrong_surface.status(),
        reqwest::StatusCode::UNAUTHORIZED
    );

    server.abort();
}

#[test]
fn companion_extension_allowlist_always_includes_official_id_and_deduplicates() {
    use super::companion_extension::{effective_extension_allowlist, OFFICIAL_EXTENSION_ID};

    let empty = effective_extension_allowlist(&[]);
    assert_eq!(empty, vec![OFFICIAL_EXTENSION_ID.to_owned()]);

    let merged = effective_extension_allowlist(&[
        OFFICIAL_EXTENSION_ID.to_ascii_uppercase(),
        "customext1".into(),
        "CUSTOMEXT1".into(),
        "  ".into(),
    ]);
    assert_eq!(
        merged,
        vec![OFFICIAL_EXTENSION_ID.to_owned(), "customext1".to_owned()]
    );
}

#[test]
fn companion_extension_syncs_in_place_and_prunes_obsolete_files() {
    use super::companion_extension::sync_directory_in_place;

    let root = std::env::temp_dir().join(format!("knovum-ext-sync-{}", uuid::Uuid::new_v4()));
    let src = root.join("src");
    let dst = root.join("dst");
    std::fs::create_dir_all(src.join("icons")).unwrap();
    std::fs::write(
        src.join("manifest.json"),
        r#"{"version":"0.6.2","version_name":"0.6.2"}"#,
    )
    .unwrap();
    std::fs::write(src.join("background.js"), "v1").unwrap();
    std::fs::write(src.join("icons/icon-16.png"), [1u8, 2, 3]).unwrap();

    // First sync creates files in place.
    let (v1, _) = sync_directory_in_place(&src, &dst, "0.0.0").unwrap();
    assert_eq!(v1, "0.6.2");
    assert_eq!(std::fs::read_to_string(dst.join("background.js")).unwrap(), "v1");

    // Seed an obsolete file that should be pruned on next update.
    std::fs::write(dst.join("obsolete.js"), "stale").unwrap();
    std::fs::write(
        src.join("manifest.json"),
        r#"{"version":"0.6.3","version_name":"0.6.3"}"#,
    )
    .unwrap();
    std::fs::write(src.join("background.js"), "v2").unwrap();

    let (v2, _) = sync_directory_in_place(&src, &dst, "0.0.0").unwrap();
    assert_eq!(v2, "0.6.3");
    assert_eq!(std::fs::read_to_string(dst.join("background.js")).unwrap(), "v2");
    assert!(!dst.join("obsolete.js").exists());

    let _ = std::fs::remove_dir_all(&root);
}

#[tokio::test]
async fn companion_pair_request_requires_official_origin_and_supports_approve_and_deny() {
    use super::companion_extension::{effective_extension_allowlist, OFFICIAL_EXTENSION_ID};

    let pool = test_pool().await;
    let companion_approval = CompanionApprovalStore::default();
    let listener = TcpListener::bind((LOOPBACK_HOST, 0)).await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let state = Arc::new(GatewayHttpState {
        app: None,
        pool: pool.clone(),
        pairing: PairingStore::default(),
        companion_approval: companion_approval.clone(),
        oauth_flow: OAuthFlowStore::default(),
        expected_host: format!("{LOOPBACK_HOST}:{port}"),
        allowed_extension_ids: Arc::new(RwLock::new(effective_extension_allowlist(&[
            "thirdpartyext123".into(),
        ]))),
        version: "0.6.2".into(),
        mcp_pool: McpServicePool::default(),
        mcp_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 60,
            window: Duration::from_secs(60),
        }),
        bridge_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 60,
            window: Duration::from_secs(60),
        }),
        pair_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 10,
            window: Duration::from_secs(60),
        }),
        auth_fail_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 20,
            window: Duration::from_secs(60),
        }),
        oauth_register_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 20,
            window: Duration::from_secs(60),
        }),
        oauth_token_limiter: RateLimiter::new(RateLimitConfig {
            max_requests: 30,
            window: Duration::from_secs(60),
        }),
    });
    let server_handle = tokio::spawn(async move {
        let _ = axum::serve(listener, build_router(state)).await;
    });
    let client = reqwest::Client::new();
    let url = format!("http://{LOOPBACK_HOST}:{port}/api/v1/pair/request");

    // Non-official extension (even if manually allowlisted) cannot trigger one-click approval.
    let rejected = client
        .post(&url)
        .header(header::ORIGIN, "chrome-extension://thirdpartyext123")
        .json(&json!({ "clientName": "Third Party" }))
        .send()
        .await
        .unwrap();
    assert_eq!(rejected.status(), reqwest::StatusCode::FORBIDDEN);

    // Official extension origin enqueues pending approval and receives issued token on approval.
    let official_origin = format!("chrome-extension://{OFFICIAL_EXTENSION_ID}");
    let approval_store = companion_approval.clone();
    let approval_pool = pool.clone();
    let approver = tokio::spawn(async move {
        let pending = loop {
            let now = crate::foundation::clock::unix_time_millis().unwrap();
            if let Some(item) = approval_store.current(now) {
                break item;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        };
        let issued = credentials::create_client(
            &approval_pool,
            CreateGatewayClientRequest {
                name: pending.client_name,
                surface: GatewayClientSurface::LocalBridge,
                access_level: GatewayAccessLevel::ReadWrite,
                allowed_space_ids: None,
            },
        )
        .await
        .unwrap();
        let now = crate::foundation::clock::unix_time_millis().unwrap();
        approval_store
            .approve(&pending.request_id, issued, now)
            .unwrap();
    });

    let approved = client
        .post(&url)
        .header(header::ORIGIN, &official_origin)
        .json(&json!({ "clientName": "Chrome Companion" }))
        .send()
        .await
        .unwrap();
    approver.await.unwrap();
    assert_eq!(approved.status(), reqwest::StatusCode::CREATED);
    let body: Value = approved.json().await.unwrap();
    assert!(body["token"].as_str().unwrap().starts_with("knv_gw_"));
    assert_eq!(body["client"]["name"], "Chrome Companion");

    // Denial returns 403 immediately.
    let deny_store = companion_approval.clone();
    let denier = tokio::spawn(async move {
        let pending = loop {
            let now = crate::foundation::clock::unix_time_millis().unwrap();
            if let Some(item) = deny_store.current(now) {
                break item;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        };
        let now = crate::foundation::clock::unix_time_millis().unwrap();
        deny_store.deny(&pending.request_id, now).unwrap();
    });
    let denied = client
        .post(&url)
        .header(header::ORIGIN, &official_origin)
        .json(&json!({}))
        .send()
        .await
        .unwrap();
    denier.await.unwrap();
    assert_eq!(denied.status(), reqwest::StatusCode::FORBIDDEN);

    server_handle.abort();
}
