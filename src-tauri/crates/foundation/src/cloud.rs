//! Single canonical owner for Knovum Cloud service origins, endpoint URLs, secret keys, and
//! desktop platform identity shared across all workspace crates (`knovum-ai`, `cloud_account`,
//! `desktop`).

use std::net::{Ipv4Addr, Ipv6Addr};

const DEFAULT_API_BASE_URL: &str = "https://api.knovum.app";
const DEFAULT_WEB_BASE_URL: &str = "https://knovum.app";
const CLOUD_API_URL_ENV: &str = "KNOVUM_CLOUD_API_URL";
const CLOUD_WEB_URL_ENV: &str = "KNOVUM_CLOUD_WEB_URL";

/// Canonical encrypted secret key holding the authenticated Knovum Cloud desktop session token.
pub const SESSION_TOKEN_SECRET_KEY: &str = "cloud.account.session-token";

/// Canonical encrypted secret key holding the registered Knovum Cloud desktop device identifier.
pub const DEVICE_ID_SECRET_KEY: &str = "cloud.account.device-id";

/// Returns the configured Knovum Cloud API origin without a trailing slash.
pub fn api_base_url() -> String {
    resolve_origin(
        CLOUD_API_URL_ENV,
        option_env!("KNOVUM_CLOUD_API_URL"),
        DEFAULT_API_BASE_URL,
    )
}

/// Returns the configured Knovum Web origin without a trailing slash.
pub fn web_base_url() -> String {
    resolve_origin(
        CLOUD_WEB_URL_ENV,
        option_env!("KNOVUM_CLOUD_WEB_URL"),
        DEFAULT_WEB_BASE_URL,
    )
}

/// Joins a leading-slash API path onto the canonical Knovum Cloud API origin.
pub fn api_endpoint(path: &str) -> String {
    format!("{}{}", api_base_url(), normalize_path(path))
}

/// Joins a leading-slash web path onto the canonical Knovum Web origin.
pub fn web_endpoint(path: &str) -> String {
    format!("{}{}", web_base_url(), normalize_path(path))
}

/// Canonical Knovum Cloud desktop platform identifier (`DesktopPlatformSchema`).
pub const fn desktop_platform() -> &'static str {
    match (
        std::env::consts::OS.as_bytes(),
        std::env::consts::ARCH.as_bytes(),
    ) {
        (b"macos", b"aarch64") => "macos-arm64",
        (b"macos", _) => "macos-x64",
        (b"windows", _) => "windows-x64",
        _ => "linux-x64",
    }
}

/// Returns true when a URL hostname targets the local loopback interface (`localhost`,
/// `127.0.0.0/8`, or `::1`).
pub fn is_loopback_host(host: Option<&str>) -> bool {
    let Some(raw) = host else {
        return false;
    };
    let trimmed = raw.trim().trim_matches(|ch| ch == '[' || ch == ']');
    if trimmed.eq_ignore_ascii_case("localhost") {
        return true;
    }
    if let Ok(v4) = trimmed.parse::<Ipv4Addr>() {
        return v4.is_loopback();
    }
    if let Ok(v6) = trimmed.parse::<Ipv6Addr>() {
        return v6.is_loopback();
    }
    false
}

fn resolve_origin(env_key: &str, compile_time: Option<&str>, fallback: &str) -> String {
    let raw = std::env::var(env_key)
        .ok()
        .or_else(|| compile_time.map(str::to_owned));
    match raw {
        Some(value) => {
            let trimmed = value.trim().trim_end_matches('/');
            if trimmed.is_empty() {
                fallback.to_owned()
            } else {
                trimmed.to_owned()
            }
        }
        None => fallback.to_owned(),
    }
}

fn normalize_path(path: &str) -> String {
    if path.starts_with('/') {
        path.to_owned()
    } else {
        format!("/{path}")
    }
}

#[cfg(test)]
#[path = "cloud_tests.rs"]
mod tests;
