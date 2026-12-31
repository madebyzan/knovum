//! The window shows the app and nothing else. A link that navigated it — an Agent's answer linking
//! a path in its working directory — replaced the whole app with a page that could not load, which
//! looked like a restart and lost everything unsaved. The renderer hands external links to the
//! system; this is the boundary that holds for every frame whatever a page does.

use tauri::{Runtime, Url, Webview};

use crate::foundation::child_webview::{
    is_allowed_space_browser_url, is_app_internal_localhost_host,
};
use crate::foundation::reader_webview::{
    READER_PREVIEW_SCHEME, SOURCE_READER_WEBVIEW_LABEL, SPACE_BROWSER_WEBVIEW_PREFIX,
};

pub(super) fn allows<R: Runtime>(webview: &Webview<R>, url: &Url) -> bool {
    if webview.label() == SOURCE_READER_WEBVIEW_LABEL {
        let allowed = allows_reader_webview(url);
        if !allowed {
            log::warn!(
                "Refused to navigate {} to unsupported {} URL",
                webview.label(),
                url.scheme()
            );
        }
        return allowed;
    }
    if webview.label().starts_with(SPACE_BROWSER_WEBVIEW_PREFIX) {
        let allowed = allows_space_browser_webview(url);
        if !allowed {
            log::warn!(
                "Refused to navigate {} to unsupported {} URL",
                webview.label(),
                url.scheme()
            );
        }
        return allowed;
    }
    let dev_url = tauri::is_dev()
        .then(|| tauri::Manager::config(webview).build.dev_url.as_ref())
        .flatten();
    let allowed = serves_app(url, dev_url);
    if !allowed {
        log::warn!(
            "Refused to navigate {} away from the app to a {} URL",
            webview.label(),
            url.scheme()
        );
    }
    allowed
}

fn is_reader_preview_localhost(url: &Url) -> bool {
    if url.scheme() != "http" {
        return false;
    }
    url.host_str().is_some_and(|host| {
        let normalized = host.trim_end_matches('.');
        normalized
            .strip_suffix(".localhost")
            .or_else(|| normalized.strip_suffix(".LOCALHOST"))
            .is_some_and(|prefix| prefix.eq_ignore_ascii_case(READER_PREVIEW_SCHEME))
    })
}

fn is_disallowed_reader_host(url: &Url) -> bool {
    if !url.username().is_empty() || url.password().is_some() {
        return true;
    }
    let Some(raw_host) = url.host_str() else {
        return true;
    };
    if is_app_internal_localhost_host(Some(raw_host)) {
        return true;
    }
    let normalized = raw_host
        .trim_end_matches('.')
        .trim_start_matches('[')
        .trim_end_matches(']');
    if normalized.eq_ignore_ascii_case("localhost")
        || normalized.to_ascii_lowercase().ends_with(".localhost")
        || knovum_foundation::cloud::is_loopback_host(Some(normalized))
    {
        return true;
    }
    if let Ok(ip) = normalized.parse::<std::net::IpAddr>() {
        return !crate::foundation::public_network::public_address(ip);
    }
    false
}

fn allows_reader_webview(url: &Url) -> bool {
    match url.scheme() {
        "http" | "https" => is_reader_preview_localhost(url) || !is_disallowed_reader_host(url),
        "about" => true,
        READER_PREVIEW_SCHEME => url.host_str() == Some("localhost"),
        _ => false,
    }
}

fn allows_space_browser_webview(url: &Url) -> bool {
    is_allowed_space_browser_url(url)
}

/// What the app itself serves: its app pages (routing lives in the fragment), its assets, and
/// documents it creates in place. A path link resolves against the app's own origin, so the origin
/// alone does not make a destination the app. The `http(s)://*.localhost` forms are how Windows
/// and Android address the same protocols.
fn serves_app(url: &Url, dev_url: Option<&Url>) -> bool {
    match url.scheme() {
        "about" | "blob" | "data" => true,
        "asset" => url.host_str() == Some("localhost"),
        "tauri" => url.host_str() == Some("localhost") && is_app_page(url),
        "http" | "https" => match url.host_str() {
            Some("asset.localhost") => true,
            Some("tauri.localhost") => is_app_page(url),
            _ => dev_url.is_some_and(|dev| dev.origin() == url.origin()) && is_app_page(url),
        },
        _ => false,
    }
}

fn is_app_page(url: &Url) -> bool {
    matches!(url.path(), "" | "/" | "/index.html" | "/quick-capture.html")
}

#[cfg(test)]
#[path = "tests/navigation.rs"]
mod tests;
