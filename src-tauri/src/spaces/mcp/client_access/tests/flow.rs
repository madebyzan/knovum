use std::sync::atomic::Ordering;

use reqwest::StatusCode;

use super::super::contracts::McpClientConsentDecision;
use super::support::{harness, harness_on, parameter, VERIFIER};

#[tokio::test]
async fn an_approved_client_reads_its_space_with_rotating_tokens_until_revoked() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let authorization = harness.authorize(&client_id, &[]).await;
    let redirect = harness
        .answer(
            authorization,
            McpClientConsentDecision::Approve {
                space_id: "space-b".into(),
                write: false,
            },
        )
        .await;
    assert!(redirect.starts_with("http://localhost:50123/callback?"));
    assert_eq!(
        parameter(&redirect, "iss").as_deref(),
        Some(harness.origin.as_str())
    );
    assert_eq!(
        parameter(&redirect, "state").as_deref(),
        Some("client-state")
    );
    let code = parameter(&redirect, "code").unwrap();

    let (status, tokens) = harness.redeem(&client_id, &code).await;
    assert_eq!(status, StatusCode::OK, "{tokens}");
    assert_eq!(tokens["token_type"], "bearer");
    assert_eq!(tokens["scope"], "space:read");
    assert_eq!(tokens["expires_in"], 3600);
    let access = tokens["access_token"].as_str().unwrap();
    let served = harness.post_mcp(Some(access)).await;
    assert_eq!(served.status(), StatusCode::OK);
    assert_eq!(served.text().await.unwrap(), "space-b read");

    let (status, _) = harness.redeem(&client_id, &code).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "codes are single use");

    let first_refresh = tokens["refresh_token"].as_str().unwrap();
    let (status, rotated) = harness.refresh(&client_id, first_refresh).await;
    assert_eq!(status, StatusCode::OK, "{rotated}");
    assert_ne!(rotated["refresh_token"], tokens["refresh_token"]);
    let (status, reused) = harness.refresh(&client_id, first_refresh).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(reused["error"], "invalid_grant");

    let authorization_id: String = sqlx::query_scalar("SELECT id FROM mcp_client_authorizations")
        .fetch_one(&harness.pool)
        .await
        .unwrap();
    harness.server.revoke(&authorization_id).await.unwrap();
    assert_eq!(*harness.bridge.closed.lock().unwrap(), [authorization_id]);
    let rotated_access = rotated["access_token"].as_str().unwrap();
    assert_eq!(
        harness.post_mcp(Some(rotated_access)).await.status(),
        StatusCode::UNAUTHORIZED
    );
    let rotated_refresh = rotated["refresh_token"].as_str().unwrap();
    let (status, _) = harness.refresh(&client_id, rotated_refresh).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn tokens_are_stored_only_as_digests() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let code = harness.approved_code(&client_id, "space-a").await;
    let (_, tokens) = harness.redeem(&client_id, &code).await;
    let stored: Vec<String> = sqlx::query_scalar("SELECT token_hash FROM mcp_client_tokens")
        .fetch_all(&harness.pool)
        .await
        .unwrap();
    assert_eq!(stored.len(), 2);
    for token in [&tokens["access_token"], &tokens["refresh_token"]] {
        assert!(!stored.contains(&token.as_str().unwrap().to_owned()));
    }
}

#[tokio::test]
async fn a_wrong_code_verifier_is_rejected() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let code = harness.approved_code(&client_id, "space-a").await;
    let wrong_verifier = VERIFIER.replace('v', "w");
    let resource = harness.resource();
    let (status, error) = harness
        .token(&[
            ("grant_type", "authorization_code"),
            ("client_id", &client_id),
            ("code", &code),
            ("redirect_uri", "http://localhost:50123/callback"),
            ("code_verifier", &wrong_verifier),
            ("resource", &resource),
        ])
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error["error"], "invalid_grant");
}

#[tokio::test]
async fn a_resource_naming_another_server_is_rejected() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let refused = harness
        .authorize(&client_id, &[("resource", "http://127.0.0.1:1/mcp")])
        .await;
    assert_eq!(refused.status(), StatusCode::SEE_OTHER);
    let location = super::support::location(&refused);
    assert_eq!(
        parameter(&location, "error").as_deref(),
        Some("invalid_target")
    );
    assert_eq!(
        parameter(&location, "iss").as_deref(),
        Some(harness.origin.as_str())
    );

    let code = harness.approved_code(&client_id, "space-a").await;
    let (status, error) = harness
        .token(&[
            ("grant_type", "authorization_code"),
            ("client_id", &client_id),
            ("code", &code),
            ("redirect_uri", "http://localhost:50123/callback"),
            ("code_verifier", VERIFIER),
            ("resource", "https://elsewhere.example/mcp"),
        ])
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error["error"], "invalid_target");
}

#[tokio::test]
async fn a_token_issued_for_another_port_fails_the_audience_check() {
    let first = harness().await;
    let client_id = first.register().await;
    let code = first.approved_code(&client_id, "space-a").await;
    let (_, tokens) = first.redeem(&client_id, &code).await;
    let access = tokens["access_token"].as_str().unwrap();
    assert_eq!(first.post_mcp(Some(access)).await.status(), StatusCode::OK);

    let moved = harness_on(first.pool.clone()).await;
    assert_eq!(
        moved.post_mcp(Some(access)).await.status(),
        StatusCode::UNAUTHORIZED
    );
    let refresh = tokens["refresh_token"].as_str().unwrap();
    let (status, error) = moved.refresh(&client_id, refresh).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error["error"], "invalid_target");
}

#[tokio::test]
async fn an_expired_access_token_is_refused() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let code = harness.approved_code(&client_id, "space-a").await;
    let (_, tokens) = harness.redeem(&client_id, &code).await;
    sqlx::query("UPDATE mcp_client_tokens SET expires_at=0 WHERE kind='access'")
        .execute(&harness.pool)
        .await
        .unwrap();
    let access = tokens["access_token"].as_str().unwrap();
    assert_eq!(
        harness.post_mcp(Some(access)).await.status(),
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test]
async fn cancelling_the_run_in_knovum_ends_the_authorization() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let code = harness.approved_code(&client_id, "space-a").await;
    let (_, tokens) = harness.redeem(&client_id, &code).await;
    harness.bridge.run_cancelled.store(true, Ordering::SeqCst);
    let access = tokens["access_token"].as_str().unwrap();
    assert_eq!(
        harness.post_mcp(Some(access)).await.status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(harness.bridge.closed.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn declining_redirects_access_denied_with_the_issuer() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let authorization = harness.authorize(&client_id, &[]).await;
    let redirect = harness
        .answer(authorization, McpClientConsentDecision::Deny)
        .await;
    assert_eq!(
        parameter(&redirect, "error").as_deref(),
        Some("access_denied")
    );
    assert_eq!(
        parameter(&redirect, "iss").as_deref(),
        Some(harness.origin.as_str())
    );
    assert_eq!(
        parameter(&redirect, "state").as_deref(),
        Some("client-state")
    );
}

#[tokio::test]
async fn consent_cannot_widen_the_request_or_pick_an_unlisted_space() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let authorization = harness.authorize(&client_id, &[]).await;
    let wait = super::support::location(&authorization);
    let consent_id = wait.trim_start_matches("/authorize/wait/");
    let write = harness.server.consents.decide(
        consent_id,
        McpClientConsentDecision::Approve {
            space_id: "space-a".into(),
            write: true,
        },
    );
    assert!(write
        .unwrap_err()
        .starts_with("mcp-client-consent-scope-invalid"));
    let unlisted = harness.server.consents.decide(
        consent_id,
        McpClientConsentDecision::Approve {
            space_id: "space-z".into(),
            write: false,
        },
    );
    assert!(unlisted
        .unwrap_err()
        .starts_with("mcp-client-consent-space-invalid"));
}

#[tokio::test]
async fn write_is_granted_only_when_requested_and_approved() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let authorization = harness
        .authorize(&client_id, &[("scope", "space:read space:write")])
        .await;
    let redirect = harness
        .answer(
            authorization,
            McpClientConsentDecision::Approve {
                space_id: "space-a".into(),
                write: true,
            },
        )
        .await;
    let code = parameter(&redirect, "code").unwrap();
    let (_, tokens) = harness.redeem(&client_id, &code).await;
    assert_eq!(tokens["scope"], "space:read space:write");
    let access = tokens["access_token"].as_str().unwrap();
    let served = harness.post_mcp(Some(access)).await;
    assert_eq!(served.text().await.unwrap(), "space-a write");

    let unknown_scope = harness
        .authorize(&client_id, &[("scope", "space:admin")])
        .await;
    let location = super::support::location(&unknown_scope);
    assert_eq!(
        parameter(&location, "error").as_deref(),
        Some("invalid_scope")
    );
}

#[tokio::test]
async fn an_unregistered_redirect_uri_is_never_redirected_to() {
    let harness = harness().await;
    let client_id = harness.register().await;
    let response = harness
        .authorize(
            &client_id,
            &[("redirect_uri", "http://localhost:50123/elsewhere")],
        )
        .await;
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let unknown_client = harness.authorize("unknown", &[]).await;
    assert_eq!(unknown_client.status(), StatusCode::BAD_REQUEST);
}
