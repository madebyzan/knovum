use std::net::{IpAddr, SocketAddr};
use std::time::Duration;

#[derive(Clone, Debug)]
pub struct PublicFetchOptions {
    pub allow_http: bool,
    pub max_redirects: usize,
    pub timeout: Duration,
    pub headers: reqwest::header::HeaderMap,
    /// When true, `headers` are attached only when the current hop matches the initial URL's origin.
    pub scope_headers_to_origin: bool,
}

impl PublicFetchOptions {
    pub fn https_resource(headers: reqwest::header::HeaderMap) -> Self {
        Self {
            allow_http: false,
            max_redirects: 5,
            timeout: Duration::from_secs(120),
            headers,
            scope_headers_to_origin: true,
        }
    }
}

pub fn same_origin(left: &reqwest::Url, right: &reqwest::Url) -> bool {
    left.origin() == right.origin()
}

pub fn validate_public_url(url: &reqwest::Url, allow_http: bool) -> Result<(), String> {
    let scheme_ok = url.scheme() == "https" || (allow_http && url.scheme() == "http");
    if !scheme_ok
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(if allow_http {
            "Remote web resource URL must use credential-free HTTP or HTTPS".into()
        } else {
            "Remote resources require credential-free HTTPS URLs".into()
        });
    }
    Ok(())
}

// Provider/Agent output URLs carry no authority to reach the local network.
// Credentials supplied by the owning caller remain scoped to the initial origin.
pub async fn resource_response(
    url: reqwest::Url,
    headers: reqwest::header::HeaderMap,
) -> Result<reqwest::Response, String> {
    fetch_public(url, PublicFetchOptions::https_resource(headers)).await
}

pub async fn fetch_public(
    url: reqwest::Url,
    options: PublicFetchOptions,
) -> Result<reqwest::Response, String> {
    fetch_public_with_policy(url, options, |_, ip| public_address(ip)).await
}

pub(crate) async fn fetch_public_with_policy(
    mut url: reqwest::Url,
    options: PublicFetchOptions,
    mut allow_ip: impl FnMut(usize, IpAddr) -> bool,
) -> Result<reqwest::Response, String> {
    let authority = url.clone();
    for redirect_count in 0..=options.max_redirects {
        validate_public_url(&url, options.allow_http)?;
        let host_str = url.host_str().ok_or("Remote resource has no host")?;
        let host = host_str.trim_start_matches('[').trim_end_matches(']');
        let port = url
            .port_or_known_default()
            .ok_or("Remote resource has no port")?;
        let is_ip_literal = host.parse::<IpAddr>().is_ok();
        let addresses: Vec<SocketAddr> = match host.parse::<IpAddr>() {
            Ok(ip) => vec![SocketAddr::from((ip, port))],
            Err(_) => tokio::net::lookup_host((host, port))
                .await
                .map_err(|error| error.to_string())?
                .collect(),
        };
        if addresses.is_empty()
            || addresses
                .iter()
                .any(|address| !allow_ip(redirect_count, address.ip()))
        {
            return Err("Remote resources must resolve only to public addresses".into());
        }
        let mut builder = crate::client::client_builder()
            .no_proxy()
            .timeout(options.timeout)
            .redirect(reqwest::redirect::Policy::none());
        if !is_ip_literal {
            builder = builder.resolve_to_addrs(host, &addresses);
        }
        let client = builder.build().map_err(|error| error.to_string())?;
        let mut request = client.get(url.clone());
        if !options.scope_headers_to_origin || same_origin(&authority, &url) {
            request = request.headers(options.headers.clone());
        }
        let response = request
            .send()
            .await
            .map_err(|error| error.without_url().to_string())?;
        if !response.status().is_redirection() {
            return response
                .error_for_status()
                .map_err(|error| error.without_url().to_string());
        }
        if redirect_count == options.max_redirects {
            return Err("Remote resource exceeded the redirect limit".into());
        }
        let location = response
            .headers()
            .get(reqwest::header::LOCATION)
            .and_then(|value| value.to_str().ok())
            .ok_or("Remote resource redirect has no location")?;
        url = url.join(location).map_err(|error| error.to_string())?;
    }
    Err("Remote resource exceeded the redirect limit".into())
}

#[cfg(test)]
#[path = "tests/public_network.rs"]
mod tests;

pub fn public_address(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [first, second, third, _] = ip.octets();
            !ip.is_private()
                && !ip.is_loopback()
                && !ip.is_link_local()
                && !ip.is_unspecified()
                && !ip.is_broadcast()
                && !ip.is_multicast()
                && !ip.is_documentation()
                && first != 0
                && first < 240
                && !(first == 192 && second == 0 && third == 0)
                && !(first == 192 && second == 88 && third == 99)
                // RFC 2544 (`198.18.0.0/15`, and IPv6 `2001:2::/48` below) is intentionally
                // permitted because desktop Fake-IP TUN proxies synthesize these addresses for
                // public hostnames.
                && !(first == 100 && (64..=127).contains(&second))
        }
        IpAddr::V6(ip) => ip.to_ipv4_mapped().map_or_else(
            || {
                let [first, second, ..] = ip.segments();
                (first & 0xe000) == 0x2000
                    && first != 0x2002
                    && !(first == 0x2001 && ((second < 0x0200 && second != 2) || second == 0x0db8))
                    && !(first == 0x3fff && (second & 0xf000) == 0)
            },
            |ip| public_address(IpAddr::V4(ip)),
        ),
    }
}
