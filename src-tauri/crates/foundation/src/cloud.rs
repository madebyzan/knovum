//! Single canonical owner for Knovum Cloud service origins, endpoint URLs, secret keys, and
//! desktop platform identity shared across all workspace crates (`knovum-ai`, `cloud_account`,
//! `desktop`). Origins are baked at compile time from root `.env.example` + local `.env` by
//! `build.rs`.

use std::net::{Ipv4Addr, Ipv6Addr};

/// Compile-time Knovum Cloud API origin without a trailing slash.
pub const API_BASE_URL: &str = env!("KNOVUM_CLOUD_API_URL");

/// Compile-time Knovum Cloud R2 assets CDN origin without a trailing slash.
pub const ASSETS_BASE_URL: &str = env!("KNOVUM_CLOUD_ASSETS_URL");

/// Compile-time Knovum Web origin without a trailing slash.
pub const WEB_BASE_URL: &str = env!("KNOVUM_CLOUD_WEB_URL");

const REGISTRY_PUBLIC_KEY: &str = env!("KNOVUM_REGISTRY_PUBLIC_KEY");

/// Canonical encrypted secret key holding the authenticated Knovum Cloud desktop session token.
pub const SESSION_TOKEN_SECRET_KEY: &str = "cloud.account.session-token";

/// Canonical encrypted secret key holding the registered Knovum Cloud desktop device identifier.
pub const DEVICE_ID_SECRET_KEY: &str = "cloud.account.device-id";

/// Returns the Knovum Cloud API origin without a trailing slash.
pub const fn api_base_url() -> &'static str {
    API_BASE_URL
}

/// Returns the Knovum Cloud public R2 assets CDN origin without a trailing slash.
pub const fn assets_base_url() -> &'static str {
    ASSETS_BASE_URL
}

/// Returns the Knovum Web origin without a trailing slash.
pub const fn web_base_url() -> &'static str {
    WEB_BASE_URL
}

/// Returns the optional Ed25519 registry signing public key baked at compile time.
pub fn registry_public_key() -> Option<&'static str> {
    let trimmed = REGISTRY_PUBLIC_KEY.trim();
    (!trimmed.is_empty()).then_some(trimmed)
}

/// Joins a leading-slash API path onto the canonical Knovum Cloud API origin.
pub fn api_endpoint(path: &str) -> String {
    format!("{}{}", API_BASE_URL, normalize_path(path))
}

/// Joins a leading-slash asset path onto the canonical Knovum Cloud assets CDN origin.
pub fn assets_endpoint(path: &str) -> String {
    format!("{}{}", ASSETS_BASE_URL, normalize_path(path))
}

/// Joins a leading-slash web path onto the canonical Knovum Web origin.
pub fn web_endpoint(path: &str) -> String {
    format!("{}{}", WEB_BASE_URL, normalize_path(path))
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
