use url::{Host, Url};

/// Native MCP clients receive the authorization response on a loopback listener (RFC 8252 §7.3).
/// Knovum accepts nothing else, so a code can never leave the machine.
pub(super) fn is_loopback_redirect(uri: &str) -> bool {
    let Ok(url) = Url::parse(uri) else {
        return false;
    };
    url.scheme() == "http"
        && url.fragment().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && is_loopback_host(&url)
}

fn is_loopback_host(url: &Url) -> bool {
    match url.host() {
        Some(Host::Domain(domain)) => domain == "localhost",
        Some(Host::Ipv4(address)) => address.is_loopback(),
        Some(Host::Ipv6(address)) => address.is_loopback(),
        None => false,
    }
}

/// RFC 8252 §7.3: a loopback redirect matches its registration on any port, since the client
/// picks a free one at request time.
pub(super) fn is_registered(registered: &[String], requested: &str) -> bool {
    let Ok(requested) = Url::parse(requested) else {
        return false;
    };
    registered.iter().any(|candidate| {
        Url::parse(candidate).is_ok_and(|candidate| same_except_port(&candidate, &requested))
    })
}

fn same_except_port(registered: &Url, requested: &Url) -> bool {
    registered.scheme() == requested.scheme()
        && registered.host() == requested.host()
        && registered.path() == requested.path()
        && registered.query() == requested.query()
}

pub(super) fn host_label(uri: &str) -> String {
    Url::parse(uri)
        .ok()
        .and_then(|url| url.host_str().map(str::to_owned))
        .unwrap_or_default()
}

pub(super) fn with_parameters(uri: &str, parameters: &[(&str, &str)]) -> Result<String, String> {
    let mut url = Url::parse(uri).map_err(|error| error.to_string())?;
    url.query_pairs_mut().extend_pairs(parameters);
    Ok(url.into())
}
