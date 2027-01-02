use std::{
    sync::{Arc, RwLock},
    time::Duration,
};

use axum::http::header;
use base64::Engine;
use oauth2::TokenResponse;
use rmcp::transport::auth::{
    AuthorizationManager, AuthorizationRequest, CredentialStore, InMemoryCredentialStore,
    OAuthState,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
    SqlitePool,
};
use tokio::net::TcpListener;
use uuid::Uuid;

use super::super::{
    audit,
    contracts::{
        GatewayAccessLevel, GatewayClientAuthMethod, GatewayClientSurface,
        UpdateGatewayClientRequest,
    },
    credentials,
    http_state::GatewayHttpState,
    mcp_pool::McpServicePool,
    oauth::{
        contracts::{build_redirect_url, ApprovedGrant},
        flow::OAuthFlowStore,
        tokens as oauth_store,
    },
    oauth_http::protocol::{
        redirect_uri_matches_registered, suggest_access_level, validate_loopback_redirect_uri,
    },
    pairing::PairingStore,
    server::build_router,
};
use crate::foundation::local_http::{RateLimitConfig, RateLimiter, LOOPBACK_HOST};

async fn oauth_test_pool() -> SqlitePool {
    let options = SqliteConnectOptions::new()
        .in_memory(true)
        .foreign_keys(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await
        .expect("in-memory sqlite with foreign keys");
    sqlx::migrate!("src/local_gateway/migrations")
        .run(&pool)
        .await
        .expect("run local_gateway migrations");
    pool
}

struct OAuthServerFixture {
    base: String,
    pool: SqlitePool,
    oauth_flow: OAuthFlowStore,
    client: reqwest::Client,
    handle: tokio::task::JoinHandle<()>,
}

impl OAuthServerFixture {
    async fn start() -> Self {
        Self::start_with_pool(oauth_test_pool().await).await
    }

    async fn start_with_pool(pool: SqlitePool) -> Self {
        let oauth_flow = OAuthFlowStore::default();
        let listener = TcpListener::bind((LOOPBACK_HOST, 0)).await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let state = Arc::new(GatewayHttpState {
            app: None,
            pool: pool.clone(),
            pairing: PairingStore::default(),
            companion_approval: crate::local_gateway::companion_approval::CompanionApprovalStore::default(),
            oauth_flow: oauth_flow.clone(),
            expected_host: format!("{LOOPBACK_HOST}:{port}"),
            allowed_extension_ids: Arc::new(RwLock::new(Vec::new())),
            version: "0.5.1".into(),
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
                max_requests: 2,
                window: Duration::from_secs(60),
            }),
            oauth_register_limiter: RateLimiter::new(RateLimitConfig {
                max_requests: 30,
                window: Duration::from_secs(60),
            }),
            oauth_token_limiter: RateLimiter::new(RateLimitConfig {
                max_requests: 30,
                window: Duration::from_secs(60),
            }),
        });
        let router = build_router(state);
        let handle = tokio::spawn(async move {
            let _ = axum::serve(listener, router).await;
        });
        let client = reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap();
        Self {
            base: format!("http://{LOOPBACK_HOST}:{port}"),
            pool,
            oauth_flow,
            client,
            handle,
        }
    }

    fn extract_handoff_payload(html: &str) -> (String, String) {
        let marker = "const body=";
        let start = html.find(marker).expect("handoff payload marker") + marker.len();
        let rest = &html[start..];
        let end = rest.find(';').expect("payload terminator");
        let parsed: Value = serde_json::from_str(&rest[..end]).expect("payload json");
        (
            parsed["requestId"].as_str().unwrap().to_owned(),
            parsed["waitToken"].as_str().unwrap().to_owned(),
        )
    }

    async fn register_dcr(&self, name: &str, redirect_uri: &str) -> String {
        let resp = self
            .client
            .post(format!("{}/oauth/register", self.base))
            .json(&json!({
                "client_name": name,
                "redirect_uris": [redirect_uri],
                "token_endpoint_auth_method": "none",
                "application_type": "native",
                "scope": "knovum:read knovum:capture knovum:write"
            }))
            .send()
            .await
            .unwrap();
        assert_eq!(resp.status(), reqwest::StatusCode::CREATED);
        let body: Value = resp.json().await.unwrap();
        body["client_id"].as_str().unwrap().to_owned()
    }

    async fn post_form(&self, path: &str, pairs: &[(&str, &str)]) -> reqwest::Response {
        let encoded = url::form_urlencoded::Serializer::new(String::new())
            .extend_pairs(pairs)
            .finish();
        self.client
            .post(format!("{}{path}", self.base))
            .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
            .body(encoded)
            .send()
            .await
            .unwrap()
    }
}

impl Drop for OAuthServerFixture {
    fn drop(&mut self) {
        self.handle.abort();
    }
}

fn pkce_challenge(verifier: &str) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

#[test]
fn oauth_flow_helpers_validate_loopback_scopes_and_query_preserving_redirects() {
    assert!(validate_loopback_redirect_uri("http://127.0.0.1:4321/cb").is_ok());
    assert!(validate_loopback_redirect_uri("http://localhost:4321/cb?mode=mcp").is_ok());
    assert!(validate_loopback_redirect_uri("http://[::1]:4321/cb").is_ok());
    assert!(validate_loopback_redirect_uri("https://evil.example/cb").is_err());
    assert!(validate_loopback_redirect_uri("http://127.0.0.1:4321/cb#frag").is_err());
    assert!(validate_loopback_redirect_uri("http://user:pass@127.0.0.1:4321/cb").is_err());

    let registered = vec!["http://127.0.0.1:4321/cb?mode=mcp".to_owned()];
    assert!(redirect_uri_matches_registered(
        "http://127.0.0.1:59999/cb?mode=mcp",
        &registered
    ));
    assert!(!redirect_uri_matches_registered(
        "http://127.0.0.1:4321/other",
        &registered
    ));

    // Single recognized scope maps cleanly; echoing all 3 scopes defaults safely to Capture.
    assert_eq!(
        suggest_access_level(Some("knovum:read"), None),
        GatewayAccessLevel::ReadOnly
    );
    assert_eq!(
        suggest_access_level(Some("knovum:write"), None),
        GatewayAccessLevel::ReadWrite
    );
    assert_eq!(
        suggest_access_level(Some("knovum:read knovum:capture knovum:write"), None),
        GatewayAccessLevel::Capture
    );
    assert_eq!(
        suggest_access_level(Some("knovum:write"), Some(GatewayAccessLevel::ReadOnly)),
        GatewayAccessLevel::ReadOnly
    );

    let url = build_redirect_url(
        "http://127.0.0.1:4321/cb?mode=mcp",
        &[("code", "abc")],
        Some("st-1"),
    )
    .unwrap();
    assert_eq!(url, "http://127.0.0.1:4321/cb?mode=mcp&code=abc&state=st-1");
    let no_state =
        build_redirect_url("http://127.0.0.1:4321/cb", &[("code", "abc")], None).unwrap();
    assert_eq!(no_state, "http://127.0.0.1:4321/cb?code=abc");
}

#[tokio::test]
async fn discovery_probes_return_www_authenticate_without_tripping_rate_limit_or_audit() {
    let fixture = OAuthServerFixture::start().await;
    // auth_fail_limiter allows only 2 failures; 5 unauthenticated probes must all return 401 + header.
    for _ in 0..5 {
        let resp = fixture
            .client
            .get(format!("{}/mcp", fixture.base))
            .send()
            .await
            .unwrap();
        assert_eq!(resp.status(), reqwest::StatusCode::UNAUTHORIZED);
        let www_auth = resp
            .headers()
            .get(header::WWW_AUTHENTICATE)
            .and_then(|v| v.to_str().ok())
            .unwrap();
        assert!(www_auth.contains("/.well-known/oauth-protected-resource/mcp"));
        assert!(!www_auth.contains("invalid_token"));
    }
    assert!(audit::list_audit_log(&fixture.pool, 20)
        .await
        .unwrap()
        .is_empty());

    // Invalid bearer token triggers error="invalid_token", audit log, and auth_fail_limiter.
    let bad = fixture
        .client
        .post(format!("{}/mcp", fixture.base))
        .header(header::AUTHORIZATION, "Bearer knv_oa_bogus")
        .send()
        .await
        .unwrap();
    assert_eq!(bad.status(), reqwest::StatusCode::UNAUTHORIZED);
    assert!(bad
        .headers()
        .get(header::WWW_AUTHENTICATE)
        .and_then(|v| v.to_str().ok())
        .unwrap()
        .contains("error=\"invalid_token\""));
    assert_eq!(
        audit::list_audit_log(&fixture.pool, 20)
            .await
            .unwrap()
            .len(),
        1
    );
}

#[tokio::test]
async fn dcr_and_authorize_enforce_validation_csp_open_redirect_and_same_origin_wait() {
    let fixture = OAuthServerFixture::start().await;
    // Reject non-loopback redirect_uri with flat RFC 7591 error JSON.
    let bad_dcr = fixture
        .client
        .post(format!("{}/oauth/register", fixture.base))
        .json(&json!({ "redirect_uris": ["https://attacker.example/cb"] }))
        .send()
        .await
        .unwrap();
    assert_eq!(bad_dcr.status(), reqwest::StatusCode::BAD_REQUEST);
    let bad_body: Value = bad_dcr.json().await.unwrap();
    assert_eq!(bad_body["error"], "invalid_redirect_uri");

    let client_id = fixture
        .register_dcr("CLI Client", "http://127.0.0.1:49152/callback")
        .await;

    // Open-redirect defense: unregistered redirect_uri returns 400 HTML (not 302).
    let open_redirect = fixture
        .client
        .get(format!(
            "{}/oauth/authorize?client_id={client_id}&redirect_uri=http://127.0.0.1:49152/evil&response_type=code&code_challenge={}&code_challenge_method=S256",
            fixture.base,
            pkce_challenge("verifier-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
        ))
        .send()
        .await
        .unwrap();
    assert_eq!(open_redirect.status(), reqwest::StatusCode::BAD_REQUEST);

    // Valid authorize returns hardened CSP handoff HTML allowing connect-src 'self'.
    let verifier = "verifier-0123456789abcdefghijklmnopqrstuvwxyzABCDEFG";
    let auth_resp = fixture
        .client
        .get(format!(
            "{}/oauth/authorize?client_id={client_id}&redirect_uri=http://127.0.0.1:49152/callback&response_type=code&code_challenge={}&code_challenge_method=S256&state=xyz",
            fixture.base,
            pkce_challenge(verifier)
        ))
        .send()
        .await
        .unwrap();
    assert_eq!(auth_resp.status(), reqwest::StatusCode::OK);
    let csp = auth_resp
        .headers()
        .get("content-security-policy")
        .and_then(|v| v.to_str().ok())
        .unwrap()
        .to_owned();
    assert!(csp.contains("connect-src 'self'"));
    assert!(csp.contains("frame-ancestors 'none'"));
    let html = auth_resp.text().await.unwrap();
    let (request_id, wait_token) = OAuthServerFixture::extract_handoff_payload(&html);

    // Third-party Origin on /oauth/authorize/wait must be 403.
    let cross_origin_wait = fixture
        .client
        .post(format!("{}/oauth/authorize/wait", fixture.base))
        .header(header::ORIGIN, "https://attacker.example")
        .json(&json!({ "requestId": request_id, "waitToken": wait_token }))
        .send()
        .await
        .unwrap();
    assert_eq!(cross_origin_wait.status(), reqwest::StatusCode::FORBIDDEN);

    // Approve BEFORE /wait connects (verifies zero lost-wakeup race).
    let now = crate::foundation::clock::unix_time_millis().unwrap();
    fixture
        .oauth_flow
        .approve(
            &request_id,
            ApprovedGrant {
                name: "CLI Client".into(),
                access_level: GatewayAccessLevel::ReadOnly,
                allowed_space_ids: Some(vec!["space-1".into()]),
            },
            now,
        )
        .unwrap();

    let wait_resp = fixture
        .client
        .post(format!("{}/oauth/authorize/wait", fixture.base))
        .header(header::ORIGIN, &fixture.base)
        .json(&json!({ "requestId": request_id, "waitToken": wait_token }))
        .send()
        .await
        .unwrap();
    assert_eq!(wait_resp.status(), reqwest::StatusCode::OK);
    let wait_body: Value = wait_resp.json().await.unwrap();
    assert_eq!(wait_body["status"], "complete");
    let redirect = url::Url::parse(wait_body["redirectUrl"].as_str().unwrap()).unwrap();
    let params: std::collections::HashMap<_, _> = redirect.query_pairs().into_owned().collect();
    assert_eq!(params["state"], "xyz");
    let code = params["code"].clone();

    // Wrong PKCE verifier fails and consumes the single-use code.
    let bad_pkce = fixture
        .post_form(
            "/oauth/token",
            &[
                ("grant_type", "authorization_code"),
                ("code", code.as_str()),
                ("client_id", client_id.as_str()),
                ("redirect_uri", "http://127.0.0.1:49152/callback"),
                (
                    "code_verifier",
                    "wrong-verifier-0123456789abcdefghijklmnopqrstuvwxyz",
                ),
            ],
        )
        .await;
    assert_eq!(bad_pkce.status(), reqwest::StatusCode::BAD_REQUEST);
    assert_eq!(
        bad_pkce.json::<Value>().await.unwrap()["error"],
        "invalid_grant"
    );
}

#[tokio::test]
async fn sliding_refresh_reauth_and_explicit_revocation_lifecycle() {
    let fixture = OAuthServerFixture::start().await;
    let client_id = fixture
        .register_dcr("Refresh Client", "http://127.0.0.1:49200/callback")
        .await;
    let verifier = "verifier-9876543210zyxwvutsrqponmlkjihgfedcbaABCDEFG";
    let auth_html = fixture
        .client
        .get(format!(
            "{}/oauth/authorize?client_id={client_id}&redirect_uri=http://127.0.0.1:49200/callback&response_type=code&code_challenge={}&code_challenge_method=S256",
            fixture.base,
            pkce_challenge(verifier)
        ))
        .send()
        .await
        .unwrap()
        .text()
        .await
        .unwrap();
    let (request_id, wait_token) = OAuthServerFixture::extract_handoff_payload(&auth_html);
    let now = crate::foundation::clock::unix_time_millis().unwrap();
    fixture
        .oauth_flow
        .approve(
            &request_id,
            ApprovedGrant {
                name: "Refresh Client".into(),
                access_level: GatewayAccessLevel::Capture,
                allowed_space_ids: None,
            },
            now,
        )
        .unwrap();
    let wait_body: Value = fixture
        .client
        .post(format!("{}/oauth/authorize/wait", fixture.base))
        .json(&json!({ "requestId": request_id, "waitToken": wait_token }))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    let redirect = url::Url::parse(wait_body["redirectUrl"].as_str().unwrap()).unwrap();
    let code = redirect
        .query_pairs()
        .find(|(k, _)| k == "code")
        .unwrap()
        .1
        .into_owned();

    let token_body: Value = fixture
        .post_form(
            "/oauth/token",
            &[
                ("grant_type", "authorization_code"),
                ("code", code.as_str()),
                ("client_id", client_id.as_str()),
                ("redirect_uri", "http://127.0.0.1:49200/callback"),
                ("code_verifier", verifier),
            ],
        )
        .await
        .json()
        .await
        .unwrap();
    let access_1 = token_body["access_token"].as_str().unwrap().to_owned();
    let refresh_1 = token_body["refresh_token"].as_str().unwrap().to_owned();
    assert_eq!(token_body["scope"], "knovum:capture");
    assert_eq!(token_body["expires_in"], 7 * 24 * 3_600);

    // Client appears unified in gateway_clients as auth_method = oauth and rejects static rotate.
    let clients = credentials::list_clients(&fixture.pool).await.unwrap();
    assert_eq!(clients.len(), 1);
    assert_eq!(clients[0].auth_method, GatewayClientAuthMethod::OAuth);
    assert_eq!(clients[0].surface, GatewayClientSurface::ExternalMcp);
    assert_eq!(
        credentials::rotate_token(&fixture.pool, &clients[0].id)
            .await
            .unwrap_err(),
        "gateway-oauth-client-cannot-rotate-static-token"
    );

    // Downgrade permissions in Settings; refresh ignores stale scope & returns live scope.
    credentials::update_client(
        &fixture.pool,
        UpdateGatewayClientRequest {
            client_id: clients[0].id.clone(),
            name: "Refresh Client".into(),
            access_level: GatewayAccessLevel::ReadOnly,
            allowed_space_ids: None,
            enabled: true,
        },
    )
    .await
    .unwrap();

    let refreshed: Value = fixture
        .post_form(
            "/oauth/token",
            &[
                ("grant_type", "refresh_token"),
                ("refresh_token", refresh_1.as_str()),
                ("client_id", client_id.as_str()),
                ("resource", &format!("{}/mcp/", fixture.base)),
                ("scope", "knovum:write"),
            ],
        )
        .await
        .json()
        .await
        .unwrap();
    let access_2 = refreshed["access_token"].as_str().unwrap().to_owned();
    let refresh_2 = refreshed["refresh_token"].as_str().unwrap().to_owned();
    assert_eq!(refreshed["scope"], "knovum:read");
    assert_eq!(refreshed["expires_in"], 7 * 24 * 3_600);
    assert_ne!(access_1, access_2);
    assert_eq!(refresh_1, refresh_2);

    // Repeated refresh via JSON body + Basic client_id header (non-rotating CLI interop) succeeds cleanly.
    let basic_auth = base64::engine::general_purpose::STANDARD.encode(format!("{client_id}:"));
    let second_refresh = fixture
        .client
        .post(format!("{}/oauth/token", fixture.base))
        .header(header::AUTHORIZATION, format!("Basic {basic_auth}"))
        .json(&json!({
            "grant_type": "refresh_token",
            "refresh_token": refresh_1,
            "resource": fixture.base,
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(second_refresh.status(), reqwest::StatusCode::OK);
    let second_body: Value = second_refresh.json().await.unwrap();
    let access_2b = second_body["access_token"].as_str().unwrap().to_owned();
    assert_ne!(access_2b, access_2);

    let now_after = crate::foundation::clock::unix_time_millis().unwrap();
    assert!(
        oauth_store::authenticate_oauth_access_token(&fixture.pool, &access_2, now_after)
            .await
            .is_ok()
    );
    assert!(
        oauth_store::authenticate_oauth_access_token(&fixture.pool, &access_2b, now_after)
            .await
            .is_ok()
    );

    // Expired access tokens on /mcp return RFC 6750 error_description and never trip auth_fail_limiter into 429.
    sqlx::query("UPDATE gateway_oauth_tokens SET access_expires_at = $1")
        .bind(now_after - 1_000)
        .execute(&fixture.pool)
        .await
        .unwrap();
    for _ in 0..4 {
        let expired_resp = fixture
            .client
            .post(format!("{}/mcp", fixture.base))
            .header(header::AUTHORIZATION, format!("bearer {access_2}"))
            .send()
            .await
            .unwrap();
        assert_eq!(expired_resp.status(), reqwest::StatusCode::UNAUTHORIZED);
        let challenge = expired_resp
            .headers()
            .get(header::WWW_AUTHENTICATE)
            .and_then(|v| v.to_str().ok())
            .unwrap();
        assert!(challenge.contains("error=\"invalid_token\""));
        assert!(challenge.contains("error_description=\"The access token expired\""));
    }

    // Explicit revocation revokes the entire token family (all access tokens + refresh token).
    let revoke = fixture
        .post_form(
            "/oauth/revoke",
            &[
                ("token", refresh_1.as_str()),
                ("client_id", client_id.as_str()),
            ],
        )
        .await;
    assert_eq!(revoke.status(), reqwest::StatusCode::OK);
    let after_revoke = fixture
        .post_form(
            "/oauth/token",
            &[
                ("grant_type", "refresh_token"),
                ("refresh_token", refresh_1.as_str()),
                ("client_id", client_id.as_str()),
            ],
        )
        .await;
    assert_eq!(after_revoke.status(), reqwest::StatusCode::BAD_REQUEST);
    assert!(
        oauth_store::authenticate_oauth_access_token(&fixture.pool, &access_2b, now_after)
            .await
            .is_err()
    );

    // Disable client -> re-authorize via OAuth -> enabled becomes 1 again; deleting client cascades tokens.
    credentials::update_client(
        &fixture.pool,
        UpdateGatewayClientRequest {
            client_id: clients[0].id.clone(),
            name: "Refresh Client".into(),
            access_level: GatewayAccessLevel::ReadOnly,
            allowed_space_ids: None,
            enabled: false,
        },
    )
    .await
    .unwrap();
    let reauth_html = fixture
        .client
        .get(format!(
            "{}/oauth/authorize?client_id={client_id}&redirect_uri=http://127.0.0.1:49200/callback&response_type=code&code_challenge={}&code_challenge_method=S256",
            fixture.base,
            pkce_challenge(verifier)
        ))
        .send()
        .await
        .unwrap()
        .text()
        .await
        .unwrap();
    let (re_id, re_wait) = OAuthServerFixture::extract_handoff_payload(&reauth_html);
    let pending = fixture.oauth_flow.current_pending(now_after).unwrap();
    assert_eq!(
        pending.existing_client_id.as_deref(),
        Some(clients[0].id.as_str())
    );
    fixture
        .oauth_flow
        .approve(
            &re_id,
            ApprovedGrant {
                name: "Refresh Client".into(),
                access_level: GatewayAccessLevel::ReadWrite,
                allowed_space_ids: None,
            },
            now_after,
        )
        .unwrap();
    let re_wait_body: Value = fixture
        .client
        .post(format!("{}/oauth/authorize/wait", fixture.base))
        .json(&json!({ "requestId": re_id, "waitToken": re_wait }))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    let re_code = url::Url::parse(re_wait_body["redirectUrl"].as_str().unwrap())
        .unwrap()
        .query_pairs()
        .find(|(k, _)| k == "code")
        .unwrap()
        .1
        .into_owned();
    let re_tokens: Value = fixture
        .post_form(
            "/oauth/token",
            &[
                ("grant_type", "authorization_code"),
                ("code", re_code.as_str()),
                ("client_id", client_id.as_str()),
                ("redirect_uri", "http://127.0.0.1:49200/callback"),
                ("code_verifier", verifier),
            ],
        )
        .await
        .json()
        .await
        .unwrap();
    let access_3 = re_tokens["access_token"].as_str().unwrap();
    let authed =
        oauth_store::authenticate_oauth_access_token(&fixture.pool, access_3, now_after + 1)
            .await
            .unwrap();
    assert!(authed.enabled);
    assert_eq!(authed.access_level, GatewayAccessLevel::ReadWrite);

    // Deleting the client cascades to gateway_oauth_tokens (verified because foreign_keys=ON).
    credentials::delete_client(&fixture.pool, &authed.id)
        .await
        .unwrap();
    let remaining_tokens: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM gateway_oauth_tokens")
        .fetch_one(&fixture.pool)
        .await
        .unwrap();
    assert_eq!(remaining_tokens, 0);
}

#[tokio::test]
async fn rmcp_oauth_client_completes_full_discovery_dcr_pkce_and_token_exchange() {
    let fixture = OAuthServerFixture::start().await;
    let resource = format!("{}/mcp", fixture.base);
    let store = InMemoryCredentialStore::new();
    let mut manager = AuthorizationManager::new(&resource).await.unwrap();
    manager.set_credential_store(store.clone());
    let mut state = OAuthState::Unauthorized(manager);
    state
        .start_authorization(AuthorizationRequest::new("http://127.0.0.1:49300/callback"))
        .await
        .unwrap();

    let auth_url = state.get_authorization_url().await.unwrap();
    let html = fixture
        .client
        .get(&auth_url)
        .send()
        .await
        .unwrap()
        .text()
        .await
        .unwrap();
    let (request_id, wait_token) = OAuthServerFixture::extract_handoff_payload(&html);
    let now = crate::foundation::clock::unix_time_millis().unwrap();
    let pending = fixture.oauth_flow.current_pending(now).unwrap();
    // rmcp echoes all scopes_supported -> safely suggests Capture rather than ReadWrite.
    assert_eq!(pending.suggested_access_level, GatewayAccessLevel::Capture);

    fixture
        .oauth_flow
        .approve(
            &request_id,
            ApprovedGrant {
                name: "RMCP E2E Client".into(),
                access_level: GatewayAccessLevel::Capture,
                allowed_space_ids: None,
            },
            now,
        )
        .unwrap();

    let wait_body: Value = fixture
        .client
        .post(format!("{}/oauth/authorize/wait", fixture.base))
        .json(&json!({ "requestId": request_id, "waitToken": wait_token }))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    let redirect_url = wait_body["redirectUrl"].as_str().unwrap();

    state.handle_callback_url(redirect_url).await.unwrap();
    let stored = store.load().await.unwrap().unwrap();
    assert_eq!(stored.granted_scopes, vec!["knovum:capture"]);
    let token_response = stored.token_response.unwrap();
    let access_token = token_response.access_token().secret();
    assert!(access_token.starts_with(oauth_store::ACCESS_TOKEN_PREFIX));
    let client = oauth_store::authenticate_oauth_access_token(&fixture.pool, access_token, now + 5)
        .await
        .unwrap();
    assert_eq!(client.name, "RMCP E2E Client");
}

#[tokio::test]
async fn concurrent_refresh_token_under_wal_pool_succeeds_without_revoking_family() {
    let db_path = std::env::temp_dir().join(format!("knovum-oauth-wal-{}.db", Uuid::new_v4()));
    let options = SqliteConnectOptions::new()
        .filename(&db_path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(Duration::from_secs(5));
    let pool = SqlitePoolOptions::new()
        .max_connections(4)
        .connect_with(options)
        .await
        .expect("wal sqlite pool");
    sqlx::migrate!("src/local_gateway/migrations")
        .run(&pool)
        .await
        .expect("run migrations");

    let fixture = OAuthServerFixture::start_with_pool(pool).await;
    let client_id = fixture
        .register_dcr("Concurrent Client", "http://127.0.0.1:49400/callback")
        .await;
    let verifier = "verifier-concurrent-0123456789abcdefghijklmnopqrstuvwxyz";
    let html = fixture
        .client
        .get(format!(
            "{}/oauth/authorize?client_id={client_id}&redirect_uri=http://127.0.0.1:49400/callback&response_type=code&code_challenge={}&code_challenge_method=S256",
            fixture.base,
            pkce_challenge(verifier)
        ))
        .send()
        .await
        .unwrap()
        .text()
        .await
        .unwrap();
    let (request_id, wait_token) = OAuthServerFixture::extract_handoff_payload(&html);
    let now = crate::foundation::clock::unix_time_millis().unwrap();
    fixture
        .oauth_flow
        .approve(
            &request_id,
            ApprovedGrant {
                name: "Concurrent Client".into(),
                access_level: GatewayAccessLevel::Capture,
                allowed_space_ids: None,
            },
            now,
        )
        .unwrap();
    let wait_body: Value = fixture
        .client
        .post(format!("{}/oauth/authorize/wait", fixture.base))
        .json(&json!({ "requestId": request_id, "waitToken": wait_token }))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    let code = url::Url::parse(wait_body["redirectUrl"].as_str().unwrap())
        .unwrap()
        .query_pairs()
        .find(|(k, _)| k == "code")
        .unwrap()
        .1
        .into_owned();
    let token_body: Value = fixture
        .post_form(
            "/oauth/token",
            &[
                ("grant_type", "authorization_code"),
                ("code", code.as_str()),
                ("client_id", client_id.as_str()),
                ("redirect_uri", "http://127.0.0.1:49400/callback"),
                ("code_verifier", verifier),
            ],
        )
        .await
        .json()
        .await
        .unwrap();
    let refresh_1 = token_body["refresh_token"].as_str().unwrap().to_owned();

    // Two concurrent refreshes on the same refresh_token both succeed cleanly without self-revoking.
    let refresh_form = [
        ("grant_type", "refresh_token"),
        ("refresh_token", refresh_1.as_str()),
        ("client_id", client_id.as_str()),
    ];
    let (r1, r2) = tokio::join!(
        fixture.post_form("/oauth/token", &refresh_form),
        fixture.post_form("/oauth/token", &refresh_form)
    );
    assert_eq!(r1.status(), reqwest::StatusCode::OK);
    assert_eq!(r2.status(), reqwest::StatusCode::OK);
    let body1: Value = r1.json().await.unwrap();
    let body2: Value = r2.json().await.unwrap();
    let access_a = body1["access_token"].as_str().unwrap();
    let access_b = body2["access_token"].as_str().unwrap();
    assert_ne!(access_a, access_b);
    let now_after = crate::foundation::clock::unix_time_millis().unwrap();
    assert!(
        oauth_store::authenticate_oauth_access_token(&fixture.pool, access_a, now_after)
            .await
            .is_ok()
    );
    assert!(
        oauth_store::authenticate_oauth_access_token(&fixture.pool, access_b, now_after)
            .await
            .is_ok()
    );

    drop(fixture);
    let _ = std::fs::remove_file(&db_path);
    let _ = std::fs::remove_file(db_path.with_extension("db-wal"));
    let _ = std::fs::remove_file(db_path.with_extension("db-shm"));
}
