use super::*;

fn url(value: &str) -> Url {
    Url::parse(value).unwrap()
}

#[test]
fn the_app_and_what_it_serves_stay_in_the_window() {
    for allowed in [
        "tauri://localhost",
        "tauri://localhost/",
        "tauri://localhost/index.html#/spaces/b9e3a6dc",
        "tauri://localhost/quick-capture.html",
        "http://tauri.localhost/index.html",
        "http://tauri.localhost/quick-capture.html",
        "https://tauri.localhost/",
        "asset://localhost/%2FUsers%2Fme%2Fpreview.html",
        "http://asset.localhost/preview.html",
        "about:blank",
        "about:srcdoc",
        "blob:tauri://localhost/0b6c",
        "data:text/html,<p>x</p>",
    ] {
        assert!(serves_app(&url(allowed), None), "{allowed}");
    }
}

#[test]
fn a_link_never_takes_the_window_away_from_the_app() {
    // An Agent's answer linked `/Users/…/PPT摘要.md`; the page resolved it against its own
    // origin and the window left the app for a page that does not exist.
    for refused in [
        "tauri://localhost/Users/me/agent-workspaces/PPT%E6%91%98%E8%A6%81.md",
        "http://tauri.localhost/Users/me/notes.md",
        "file:///Users/me/agent-workspaces/PPT%E6%91%98%E8%A6%81.md",
        "https://example.com/",
        "http://localhost:1420/",
        "mailto:someone@example.com",
        "tauri://elsewhere/",
        "knovum-preview://localhost/token",
        "http://knovum-preview.localhost/token",
    ] {
        assert!(!serves_app(&url(refused), None), "{refused}");
    }
}

#[test]
fn reader_webview_allows_http_about_and_local_preview_scheme_only() {
    for allowed in [
        "https://example.com/",
        "about:blank",
        "knovum-preview://localhost/abc-123",
        "http://knovum-preview.localhost/abc-123",
    ] {
        assert!(allows_reader_webview(&url(allowed)), "{allowed}");
    }
    for refused in [
        "file:///etc/passwd",
        "tauri://localhost/",
        "asset://localhost/foo.html",
        "http://tauri.localhost/index.html",
        "http://tauri.localhost./index.html",
        "http://asset.localhost/foo.html",
        "https://ipc.localhost/",
        "http://localhost:8080/",
        "http://127.0.0.1:8080/",
        "http://[::1]:8080/",
        "http://192.168.1.10/",
        "http://169.254.169.254/latest/meta-data/",
        "https://user:pass@example.com/",
        "javascript:alert(1)",
        "knovum-preview://evil.example/abc",
    ] {
        assert!(!allows_reader_webview(&url(refused)), "{refused}");
    }
}

#[test]
fn space_browser_webview_behaves_like_browser_while_protecting_app_internal_schemes() {
    for allowed in [
        "https://creator.xiaohongshu.com/publish/publish",
        "https://x.com/compose/post",
        "http://localhost:3000/",
        "about:blank",
        "blob:https://www.baidu.com/abc",
        "data:text/html,<p>ok</p>",
        "javascript:void(0)",
        "mailto:hello@example.com",
    ] {
        assert!(allows_space_browser_webview(&url(allowed)), "{allowed}");
    }
    for refused in [
        "file:///etc/passwd",
        "tauri://localhost/",
        "asset://localhost/foo.png",
        "ipc://localhost/",
        "http://tauri.localhost/index.html",
        "http://asset.localhost/preview.html",
        "http://knovum-preview.localhost/abc",
        "knovum-preview://localhost/abc",
        "blob:tauri://localhost/abc",
        "smb://server/share",
    ] {
        assert!(!allows_space_browser_webview(&url(refused)), "{refused}");
    }
}

#[test]
fn a_development_build_serves_the_app_from_its_dev_server() {
    let dev = url("http://localhost:1420");
    assert!(serves_app(
        &url("http://localhost:1420/#/space"),
        Some(&dev)
    ));
    assert!(serves_app(
        &url("http://localhost:1420/quick-capture.html"),
        Some(&dev)
    ));
    assert!(!serves_app(
        &url("http://localhost:1420/Users/me/notes.md"),
        Some(&dev)
    ));
    assert!(!serves_app(&url("http://localhost:3000/"), Some(&dev)));
}
