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
fn resolves_origin_trims_slashes_and_falls_back_on_blank() {
    assert_eq!(
        resolve_origin(
            "__KNOVUM_UNSET_TEST_VAR__",
            Some(" https://x.test/// "),
            "https://d.test"
        ),
        "https://x.test"
    );
    assert_eq!(
        resolve_origin("__KNOVUM_UNSET_TEST_VAR__", Some("   "), "https://d.test"),
        "https://d.test"
    );
}
