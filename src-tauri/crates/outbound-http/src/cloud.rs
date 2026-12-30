//! Shared Knovum Cloud HTTP clients and URL validation for cloud account, analytics, and media calls.

use std::sync::LazyLock;
use std::time::Duration;

use knovum_foundation::cloud;

const DEFAULT_CLOUD_TIMEOUT: Duration = Duration::from_secs(15);

pub static PROD_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    crate::client::client_builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(DEFAULT_CLOUD_TIMEOUT)
        .build()
        .expect("Knovum Cloud production HTTP client")
});

pub static LOOPBACK_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(DEFAULT_CLOUD_TIMEOUT)
        .build()
        .expect("Knovum Cloud loopback HTTP client")
});

/// Validates a Knovum Cloud URL (credential-free `https://`, or loopback `http://` for local dev)
/// and returns the matching shared HTTP client alongside the parsed URL.
pub fn validate_cloud_url(
    raw_url: &str,
) -> Result<(&'static reqwest::Client, reqwest::Url), String> {
    let parsed =
        reqwest::Url::parse(raw_url).map_err(|_| "Knovum Cloud API URL is invalid.".to_owned())?;
    let is_loopback = cloud::is_loopback_host(parsed.host_str());
    let scheme_ok = parsed.scheme() == "https" || (parsed.scheme() == "http" && is_loopback);
    if !scheme_ok
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err(
            "Knovum Cloud API URL must be a credential-free https:// URL (or localhost http:// for development)."
                .to_owned(),
        );
    }
    let client = if is_loopback {
        &*LOOPBACK_CLIENT
    } else {
        &*PROD_CLIENT
    };
    Ok((client, parsed))
}
