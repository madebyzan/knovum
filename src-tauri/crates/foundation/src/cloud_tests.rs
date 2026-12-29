use super::*;

#[test]
fn normalizes_paths_with_single_leading_slash() {
    assert_eq!(normalize_path("v1/auth/me"), "/v1/auth/me");
    assert_eq!(normalize_path("/v1/auth/me"), "/v1/auth/me");
}

#[test]
fn recognizes_ipv4_ipv6_and_case_insensitive_loopback_hosts() {
    assert!(is_loopback_host(Some("localhost")));
    assert!(is_loopback_host(Some("LOCALHOST")));
    assert!(is_loopback_host(Some("127.0.0.1")));
    assert!(is_loopback_host(Some("127.42.0.9")));
    assert!(is_loopback_host(Some("::1")));
    assert!(is_loopback_host(Some("[::1]")));
    assert!(!is_loopback_host(Some("api.knovum.app")));
    assert!(!is_loopback_host(Some("192.168.1.1")));
    assert!(!is_loopback_host(None));
}

#[test]
fn compile_time_origins_are_trimmed_http_urls() {
    for origin in [api_base_url(), assets_base_url(), web_base_url()] {
        assert!(!origin.is_empty());
        assert!(!origin.ends_with('/'));
        assert!(origin.starts_with("https://") || origin.starts_with("http://"));
    }
}
