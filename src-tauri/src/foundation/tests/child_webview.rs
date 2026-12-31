use tauri::Url;

use super::{is_allowed_space_browser_url, parse_http_url, resolve_bounds, HttpUrlSchemePolicy};

fn url(raw: &str) -> Url {
    Url::parse(raw).unwrap()
}

#[test]
fn parses_http_urls_case_insensitively_and_rejects_non_http_schemes() {
    assert_eq!(
        parse_http_url(
            "HTTPS://Example.com/path",
            HttpUrlSchemePolicy::DefaultHttps
        )
        .unwrap()
        .as_str(),
        "https://example.com/path"
    );
    assert_eq!(
        parse_http_url("baidu.com", HttpUrlSchemePolicy::DefaultHttps)
            .unwrap()
            .as_str(),
        "https://baidu.com/"
    );
    assert_eq!(
        parse_http_url("localhost:3000/app", HttpUrlSchemePolicy::DefaultHttps)
            .unwrap()
            .as_str(),
        "https://localhost:3000/app"
    );
    assert!(parse_http_url("mailto:user@example.com", HttpUrlSchemePolicy::DefaultHttps).is_err());
    assert!(parse_http_url("file:///etc/passwd", HttpUrlSchemePolicy::DefaultHttps).is_err());
    assert!(parse_http_url("javascript:alert(1)", HttpUrlSchemePolicy::DefaultHttps).is_err());
    assert!(parse_http_url("tauri://localhost/", HttpUrlSchemePolicy::DefaultHttps).is_err());
    assert!(parse_http_url("http://tauri.localhost/", HttpUrlSchemePolicy::DefaultHttps).is_err());
    assert!(parse_http_url(
        "http://tauri.localhost./",
        HttpUrlSchemePolicy::DefaultHttps
    )
    .is_err());
    assert!(parse_http_url(
        "http://asset.localhost/a",
        HttpUrlSchemePolicy::DefaultHttps
    )
    .is_err());
    assert!(parse_http_url("http://ipc.localhost/", HttpUrlSchemePolicy::DefaultHttps).is_err());
    assert!(parse_http_url(
        "http://knovum-preview.localhost/a",
        HttpUrlSchemePolicy::DefaultHttps
    )
    .is_err());
    assert!(parse_http_url("baidu.com", HttpUrlSchemePolicy::RequireExplicit).is_err());
}

#[test]
fn space_browser_allowlist_blocks_internal_hosts_blobs_and_unknown_schemes() {
    for allowed in [
        "https://www.baidu.com/",
        "http://localhost:3000/",
        "about:blank",
        "blob:https://www.baidu.com/abc",
        "data:text/html,<p>ok</p>",
        "javascript:void(0)",
        "mailto:hello@example.com",
    ] {
        assert!(is_allowed_space_browser_url(&url(allowed)), "{allowed}");
    }
    for refused in [
        "file:///etc/passwd",
        "tauri://localhost/",
        "asset://localhost/foo.png",
        "ipc://localhost/",
        "knovum-preview://localhost/abc",
        "http://knovum-preview.localhost/abc",
        "https://knovum-preview.localhost/abc",
        "http://tauri.localhost/index.html",
        "http://tauri.localhost./index.html",
        "http://asset.localhost/preview.html",
        "https://ipc.localhost./",
        "blob:tauri://localhost/abc",
        "blob:file:///etc/passwd",
        "smb://server/share",
        "vscode://file/tmp/a",
    ] {
        assert!(!is_allowed_space_browser_url(&url(refused)), "{refused}");
    }
}

#[test]
fn resolve_bounds_clamps_negative_and_rejects_non_finite() {
    let bounds = resolve_bounds(-10.0, 20.0, 0.0, 480.0).unwrap();
    assert_eq!(bounds.position.x, 0.0);
    assert_eq!(bounds.position.y, 20.0);
    assert_eq!(bounds.size.width, 1.0);
    assert_eq!(bounds.size.height, 480.0);
    assert!(resolve_bounds(f64::NAN, 0.0, 100.0, 100.0).is_err());
}
