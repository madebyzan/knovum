use super::url_normalize::normalize_url;

#[test]
fn url_normalization_strips_tracking_params_fragments_and_default_ports() {
    assert_eq!(
        normalize_url("https://Example.COM:443/docs/rag/?utm_source=x&b=2&a=1&fbclid=99#section")
            .unwrap(),
        "https://example.com/docs/rag?a=1&b=2"
    );
    assert_eq!(
        normalize_url("http://example.com:80/post/").unwrap(),
        "http://example.com/post"
    );
    assert_eq!(
        normalize_url("https://example.com/").unwrap(),
        "https://example.com/"
    );
}

#[test]
fn url_normalization_rejects_non_http_and_embedded_credentials() {
    assert!(normalize_url("javascript:alert(1)").is_err());
    assert!(normalize_url("file:///etc/passwd").is_err());
    assert!(normalize_url("https://user:pass@example.com/path").is_err());
    assert!(normalize_url("   ").is_err());
}
