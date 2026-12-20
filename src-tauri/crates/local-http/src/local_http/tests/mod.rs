use std::time::Duration;

use axum::routing::post;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use super::*;

async fn spawn_guarded_app(token: &str) -> (u16, tokio::task::JoinHandle<()>) {
    let listener = tokio::net::TcpListener::bind((LOOPBACK_HOST, 0))
        .await
        .unwrap();
    let port = listener.local_addr().unwrap().port();
    let guard = StaticTokenGuard {
        expected_host: format!("{LOOPBACK_HOST}:{port}"),
        token: token.to_owned(),
    };
    let app = Router::new()
        .route(MCP_PATH, post(|| async { StatusCode::OK }))
        .layer(middleware::from_fn_with_state(guard, static_token_guard));
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    (port, handle)
}

async fn send_oversized_content_length_head(port: u16, token: &str) -> String {
    let mut stream = TcpStream::connect((LOOPBACK_HOST, port)).await.unwrap();
    let request_head = format!(
        "POST {MCP_PATH} HTTP/1.1\r\n\
         Host: {LOOPBACK_HOST}:{port}\r\n\
         Authorization: Bearer {token}\r\n\
         Content-Length: {}\r\n\
         Expect: 100-continue\r\n\
         Connection: close\r\n\
         \r\n",
        DEFAULT_MAX_BODY_BYTES + 1
    );
    stream.write_all(request_head.as_bytes()).await.unwrap();
    stream.flush().await.unwrap();
    let mut response = Vec::new();
    stream.read_to_end(&mut response).await.unwrap();
    String::from_utf8(response).unwrap()
}

#[tokio::test]
async fn rejects_cross_origin_and_dns_rebinding_hosts_and_oversized_bodies() {
    let (port, handle) = spawn_guarded_app("secret-token").await;
    let url = mcp_endpoint(port);
    let client = reqwest::Client::builder().no_proxy().build().unwrap();

    let bad_host = client
        .post(&url)
        .header(header::HOST, format!("evil.example:{port}"))
        .header(header::AUTHORIZATION, "Bearer secret-token")
        .send()
        .await
        .unwrap();
    assert_eq!(bad_host.status(), reqwest::StatusCode::FORBIDDEN);

    let with_origin = client
        .post(&url)
        .header(header::ORIGIN, "https://attacker.example")
        .header(header::AUTHORIZATION, "Bearer secret-token")
        .send()
        .await
        .unwrap();
    assert_eq!(with_origin.status(), reqwest::StatusCode::FORBIDDEN);

    let bad_bearer = client
        .post(&url)
        .header(header::AUTHORIZATION, "Bearer wrong-token")
        .send()
        .await
        .unwrap();
    assert_eq!(bad_bearer.status(), reqwest::StatusCode::UNAUTHORIZED);

    let oversized_head = send_oversized_content_length_head(port, "secret-token").await;
    assert!(
        oversized_head.starts_with("HTTP/1.1 413 "),
        "expected HTTP 413 response, got: {oversized_head}"
    );

    let guard = StaticTokenGuard {
        expected_host: format!("{LOOPBACK_HOST}:{port}"),
        token: "secret-token".to_owned(),
    };
    let oversized_stream = Request::builder()
        .method("POST")
        .uri(MCP_PATH)
        .header(header::HOST, format!("{LOOPBACK_HOST}:{port}"))
        .header(header::AUTHORIZATION, "Bearer secret-token")
        .body(Body::from(vec![b'x'; DEFAULT_MAX_BODY_BYTES + 1]))
        .unwrap();
    assert_eq!(
        validate_static_token_request(&guard, oversized_stream)
            .await
            .err(),
        Some(StatusCode::PAYLOAD_TOO_LARGE)
    );

    let valid = client
        .post(&url)
        .header(header::AUTHORIZATION, "Bearer secret-token")
        .body("{}")
        .send()
        .await
        .unwrap();
    assert_eq!(valid.status(), reqwest::StatusCode::OK);
    handle.abort();
}

#[test]
fn extension_origin_policy_allows_exact_extension_ids_and_rejects_web_origins() {
    let allowed_ids = vec!["abcdefghijklmnop".into()];
    let policy = OriginPolicy::AllowExtensionIds(&allowed_ids);
    let allowed = Request::builder()
        .header(header::ORIGIN, "chrome-extension://abcdefghijklmnop")
        .body(Body::empty())
        .unwrap();
    assert_eq!(
        check_origin(&allowed, &policy),
        OriginVerdict::Allowed {
            cors_origin: Some("chrome-extension://abcdefghijklmnop".into())
        }
    );
    let no_origin = Request::builder().body(Body::empty()).unwrap();
    assert_eq!(
        check_origin(&no_origin, &policy),
        OriginVerdict::Allowed { cors_origin: None }
    );
    for forbidden in [
        "https://evil.example",
        "http://127.0.0.1:47821",
        "chrome-extension://other-extension",
        "chrome-extension://abcdefghijklmnop/path",
        "null",
    ] {
        let request = Request::builder()
            .header(header::ORIGIN, forbidden)
            .body(Body::empty())
            .unwrap();
        assert_eq!(
            check_origin(&request, &policy),
            OriginVerdict::Rejected,
            "origin should be rejected: {forbidden}"
        );
    }
}

#[test]
fn rate_limiter_blocks_excess_requests_within_window() {
    let limiter = RateLimiter::new(RateLimitConfig {
        max_requests: 2,
        window: Duration::from_secs(60),
    });
    assert!(limiter.check("client-a").is_ok());
    assert!(limiter.check("client-a").is_ok());
    assert!(limiter.check("client-a").is_err());
    assert!(limiter.check("client-b").is_ok());
}
