mod flow;
mod support;

use reqwest::{header, StatusCode};

use support::{harness, Harness};

#[tokio::test]
async fn metadata_documents_advertise_the_resource_and_authorization_server() {
    let harness = harness().await;
    for path in [
        "/.well-known/oauth-protected-resource",
        "/.well-known/oauth-protected-resource/mcp",
    ] {
        let metadata = harness.get_json(path).await;
        assert_eq!(metadata["resource"], harness.resource());
        assert_eq!(metadata["authorization_servers"][0], harness.origin);
        assert_eq!(
            metadata["scopes_supported"],
            serde_json::json!(["space:read", "space:write"])
        );
    }
    let authorization_server = harness
        .get_json("/.well-known/oauth-authorization-server")
        .await;
    assert_eq!(authorization_server["issuer"], harness.origin);
    assert_eq!(
        authorization_server["code_challenge_methods_supported"],
        serde_json::json!(["S256"])
    );
    assert_eq!(
        authorization_server["authorization_response_iss_parameter_supported"],
        true
    );
    assert_eq!(
        authorization_server["token_endpoint_auth_methods_supported"],
        serde_json::json!(["none"])
    );
}

#[tokio::test]
async fn unauthenticated_mcp_requests_get_a_bearer_challenge() {
    let harness = harness().await;
    let response = harness.post_mcp(None).await;
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let challenge = response.headers()[header::WWW_AUTHENTICATE]
        .to_str()
        .unwrap();
    assert_eq!(
        challenge,
        format!(
            "Bearer resource_metadata=\"{}/.well-known/oauth-protected-resource/mcp\", scope=\"space:read\"",
            harness.origin
        )
    );

    let unknown = harness.post_mcp(Some("not-a-token")).await;
    assert_eq!(unknown.status(), StatusCode::UNAUTHORIZED);
    assert!(unknown.headers()[header::WWW_AUTHENTICATE]
        .to_str()
        .unwrap()
        .ends_with("error=\"invalid_token\""));
}

#[tokio::test]
async fn browser_origins_and_foreign_hosts_are_refused() {
    let harness = harness().await;
    let with_origin = harness
        .http
        .get(harness.url("/.well-known/oauth-authorization-server"))
        .header(header::ORIGIN, "https://attacker.example")
        .send()
        .await
        .unwrap();
    assert_eq!(with_origin.status(), StatusCode::FORBIDDEN);
    let rebound = harness
        .http
        .get(harness.url("/.well-known/oauth-authorization-server"))
        .header(header::HOST, "attacker.example")
        .send()
        .await
        .unwrap();
    assert_eq!(rebound.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn registration_accepts_only_loopback_public_clients() {
    let harness: Harness = harness().await;
    for metadata in [
        serde_json::json!({"redirect_uris": ["https://example.com/callback"]}),
        serde_json::json!({"redirect_uris": []}),
        serde_json::json!({
            "redirect_uris": ["http://localhost:1/callback"],
            "token_endpoint_auth_method": "client_secret_basic"
        }),
    ] {
        let response = harness
            .http
            .post(harness.url("/register"))
            .json(&metadata)
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::BAD_REQUEST, "{metadata}");
    }
}
