use axum::http::{header, HeaderMap, HeaderValue, StatusCode};

use super::{callback_page, denial, is_valid_request, AUTHORIZATION_DEADLINE};

#[test]
fn a_provider_refusal_is_reported_as_a_denial() {
    assert_eq!(
        denial("error=access_denied&error_description=The+user+declined"),
        Some("The user declined".into()),
        "the provider's own wording says more than the error code"
    );
    assert_eq!(
        denial("error=access_denied"),
        Some("access_denied".into()),
        "a refusal without a description is still a refusal"
    );
}

#[test]
fn a_successful_callback_is_not_a_denial() {
    assert_eq!(denial("code=authorization-code&state=opaque"), None);
    assert_eq!(denial(""), None);
    assert_eq!(
        denial("error_description=stale+description"),
        None,
        "only an error parameter refuses an authorization"
    );
}

#[test]
fn the_callback_page_escapes_untrusted_text_and_sets_strict_csp() {
    let (status, headers, complete) = callback_page(None);
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers[0].0, header::CONTENT_SECURITY_POLICY);
    assert_eq!(
        headers[0].1,
        "default-src 'none'; style-src 'unsafe-inline'"
    );
    assert!(complete.0.contains("Authorization complete"));
    assert!(!complete.0.contains("<script"));
    assert!(complete.0.contains("return to Knovum"));

    let (_, _, declined) = callback_page(Some("<script>alert(\"xss\")</script>".into()));
    assert!(declined.0.contains("Authorization was declined"));
    assert!(!declined.0.contains("<script>"));
    assert!(declined
        .0
        .contains("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"));
}

#[test]
fn callback_validation_requires_loopback_host_safe_origin_and_matching_state() {
    let mut headers = HeaderMap::new();
    headers.insert(header::HOST, HeaderValue::from_static("127.0.0.1:43210"));
    assert!(is_valid_request(
        &headers,
        "code=ok&state=expected-state",
        Some("127.0.0.1:43210"),
        Some("expected-state"),
    ));
    assert!(!is_valid_request(
        &headers,
        "code=ok&state=wrong-state",
        Some("127.0.0.1:43210"),
        Some("expected-state"),
    ));
    assert!(!is_valid_request(
        &headers,
        "code=ok&state=expected-state",
        Some("127.0.0.1:9999"),
        Some("expected-state"),
    ));

    let mut bad_origin = headers.clone();
    bad_origin.insert(
        header::ORIGIN,
        HeaderValue::from_static("https://evil.test"),
    );
    assert!(!is_valid_request(
        &bad_origin,
        "code=ok&state=expected-state",
        Some("127.0.0.1:43210"),
        Some("expected-state"),
    ));
}

#[test]
fn the_browser_half_is_given_time_for_a_real_sign_in() {
    assert!(
        AUTHORIZATION_DEADLINE.as_secs() >= 600,
        "signing in, approving a workspace and a second factor outlast a couple of minutes"
    );
}
