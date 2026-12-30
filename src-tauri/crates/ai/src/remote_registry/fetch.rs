use std::time::Duration;

const REGISTRY_PATH: &str = "/v1/registry/snapshot";
const REGISTRY_CDN_PATH: &str = "/registry/snapshot.json";
const SYNC_TIMEOUT: Duration = Duration::from_secs(5);

pub(super) fn configured_registry_urls() -> Vec<String> {
    let api_url = knovum_foundation::cloud::api_endpoint(REGISTRY_PATH);
    let is_local_api = reqwest::Url::parse(&api_url)
        .ok()
        .is_some_and(|parsed| crate::transport::is_loopback_url(&parsed));
    if is_local_api {
        return vec![api_url];
    }
    vec![
        knovum_foundation::cloud::assets_endpoint(REGISTRY_CDN_PATH),
        api_url,
    ]
}

fn parse_allowed_registry_url(raw: &str) -> Result<reqwest::Url, String> {
    let parsed =
        reqwest::Url::parse(raw).map_err(|error| format!("invalid registry URL: {error}"))?;
    match parsed.scheme() {
        "https" => Ok(parsed),
        "http" if crate::transport::is_loopback_url(&parsed) => Ok(parsed),
        _ => Err(
            "remote registry URL must use https:// (or localhost http:// for development)"
                .to_owned(),
        ),
    }
}

fn build_client(url: &reqwest::Url) -> Result<reqwest::Client, String> {
    let builder = if crate::transport::is_loopback_url(url) {
        reqwest::Client::builder().no_proxy()
    } else {
        knovum_outbound_http::client::client_builder()
    };
    builder
        .redirect(reqwest::redirect::Policy::none())
        .timeout(SYNC_TIMEOUT)
        .build()
        .map_err(|error| error.to_string())
}

async fn read_bounded_bytes(
    response: &mut reqwest::Response,
    max_bytes: usize,
) -> Result<Vec<u8>, String> {
    let initial_cap = response
        .content_length()
        .and_then(|len| usize::try_from(len).ok())
        .map_or(0, |len| len.min(max_bytes));
    let mut buffer = Vec::with_capacity(initial_cap);
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| error.without_url().to_string())?
    {
        if buffer.len().saturating_add(chunk.len()) > max_bytes {
            return Err("registry snapshot exceeds size limit".to_owned());
        }
        buffer.extend_from_slice(&chunk);
    }
    Ok(buffer)
}

pub(super) async fn fetch_registry_bytes(
    urls: &[String],
    etag: Option<&str>,
    max_bytes: usize,
) -> Result<Option<(Vec<u8>, Option<String>)>, String> {
    let mut last_error = None;
    for raw_url in urls {
        let parsed_url = match parse_allowed_registry_url(raw_url) {
            Ok(parsed) => parsed,
            Err(error) => {
                last_error = Some(error);
                continue;
            }
        };
        let client = match build_client(&parsed_url) {
            Ok(client) => client,
            Err(error) => {
                last_error = Some(error);
                continue;
            }
        };
        let mut request = client.get(parsed_url).timeout(SYNC_TIMEOUT);
        if let Some(tag) = etag {
            request = request.header(reqwest::header::IF_NONE_MATCH, tag);
        }
        let mut response = match request.send().await {
            Ok(response) => response,
            Err(error) => {
                last_error = Some(error.without_url().to_string());
                continue;
            }
        };
        if response.status() == reqwest::StatusCode::NOT_MODIFIED {
            return Ok(None);
        }
        if !response.status().is_success() {
            last_error = Some(format!(
                "registry server returned HTTP {}",
                response.status().as_u16()
            ));
            continue;
        }
        if response
            .content_length()
            .is_some_and(|len| len > max_bytes as u64)
        {
            last_error = Some("registry snapshot exceeds size limit".to_owned());
            continue;
        }
        let response_etag = response
            .headers()
            .get(reqwest::header::ETAG)
            .and_then(|value| value.to_str().ok())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_owned);
        match read_bounded_bytes(&mut response, max_bytes).await {
            Ok(bytes) => return Ok(Some((bytes, response_etag))),
            Err(detail) => last_error = Some(detail),
        }
    }
    Err(last_error.unwrap_or_else(|| "no registry endpoints configured".to_owned()))
}
