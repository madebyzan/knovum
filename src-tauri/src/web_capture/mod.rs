mod body;
mod media_type;

use std::net::SocketAddr;
use std::time::Duration;

use reqwest::{
    header::{ACCEPT, ACCEPT_ENCODING, ACCEPT_LANGUAGE, LOCATION, USER_AGENT},
    Client, Response, Url,
};
use url::Host;

use crate::foundation::public_network::public_address;

pub use media_type::WebDocumentKind;

const MAX_DOCUMENT_BYTES: usize = 2 * 1024 * 1024;
const MAX_IMAGE_BYTES: usize = 32 * 1024 * 1024;
const MAX_DERIVED_REDIRECTS: usize = 10;
const USER_AGENT_VALUE: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136 Safari/537.36 Knovum/1.0";

pub(crate) enum CapturedWebResource {
    Document {
        final_url: Url,
        kind: WebDocumentKind,
        content: String,
    },
    Image {
        final_url: Url,
        media_type: mime::Mime,
        bytes: Vec<u8>,
    },
}

pub(crate) async fn capture(raw_url: &str) -> Result<CapturedWebResource, String> {
    let url = parse_url(raw_url)?;
    let client = Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|error| error.to_string())?;
    let mut response = client
        .get(url)
        .header(USER_AGENT, USER_AGENT_VALUE)
        .header(ACCEPT, "text/html,application/xhtml+xml,application/json,text/plain,image/webp,image/png,image/jpeg,image/bmp,image/tiff;q=0.9,*/*;q=0.5")
        .header(ACCEPT_LANGUAGE, "zh-CN,zh;q=0.9,en;q=0.8")
        .header(ACCEPT_ENCODING, "identity")
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;
    let final_url = response.url().clone();
    let response_type = media_type::response_media_type(&response);
    let (mut bytes, overflow) = body::read_body_prefix(&mut response, MAX_DOCUMENT_BYTES).await?;
    if let Some(media_type) =
        media_type::detect_image_media_type(response_type.clone(), &final_url, &bytes)
    {
        bytes.extend_from_slice(&overflow);
        body::read_body_remainder(&mut response, &mut bytes, MAX_IMAGE_BYTES).await?;
        return Ok(CapturedWebResource::Image {
            final_url,
            media_type,
            bytes,
        });
    }
    if !overflow.is_empty()
        || (bytes.len() == MAX_DOCUMENT_BYTES
            && response
                .chunk()
                .await
                .map_err(|error| error.to_string())?
                .is_some())
    {
        return Err("Website document exceeds the size limit".into());
    }
    let kind = media_type::classify_document(response_type.as_ref(), &final_url, &bytes)
        .ok_or_else(|| "Web resource is neither a supported document nor an image".to_owned())?;
    Ok(CapturedWebResource::Document {
        final_url,
        kind,
        content: decode_document(response_type.as_ref(), &bytes)?,
    })
}

fn decode_document(media_type: Option<&mime::Mime>, bytes: &[u8]) -> Result<String, String> {
    let (encoding, bom_length) =
        if let Some((encoding, length)) = encoding_rs::Encoding::for_bom(bytes) {
            (encoding, length)
        } else if let Some(label) = media_type.and_then(|value| value.get_param("charset")) {
            let encoding = encoding_rs::Encoding::for_label(label.as_str().as_bytes())
                .ok_or("Website document charset is not supported")?;
            (encoding, 0)
        } else {
            (encoding_rs::UTF_8, 0)
        };
    encoding
        .decode_without_bom_handling_and_without_replacement(&bytes[bom_length..])
        .map(|content| content.into_owned())
        .ok_or_else(|| "Website document contains invalid encoded text".to_owned())
}

pub(crate) async fn capture_derived_image(
    raw_url: &str,
) -> Result<(Url, mime::Mime, Vec<u8>), String> {
    let url = parse_url(raw_url)?;
    let response = public_response(url).await?;
    read_image_response(response, MAX_IMAGE_BYTES).await
}

pub(crate) async fn capture_image_bounded(
    raw_url: &str,
    max_bytes: usize,
    allowed_host_suffix: &'static str,
) -> Result<(Url, mime::Mime, Vec<u8>), String> {
    if max_bytes == 0 {
        return Err("Web image size limit must be positive".into());
    }
    let url = parse_url(raw_url)?;
    validate_asset_url(&url)?;
    validate_host_suffix(&url, allowed_host_suffix)?;
    let client = Client::builder()
        .timeout(Duration::from_secs(180))
        .redirect(reqwest::redirect::Policy::custom(move |attempt| {
            if attempt.previous().len() >= 10
                || validate_asset_url(attempt.url()).is_err()
                || validate_host_suffix(attempt.url(), allowed_host_suffix).is_err()
            {
                attempt.error("Web image redirect target is not allowed")
            } else {
                attempt.follow()
            }
        }))
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(url)
        .header(ACCEPT_ENCODING, "identity")
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;
    let final_url = response.url().clone();
    validate_asset_url(&final_url)?;
    validate_host_suffix(&final_url, allowed_host_suffix)?;
    read_image_response(response, max_bytes).await
}

fn validate_host_suffix(url: &Url, suffix: &str) -> Result<(), String> {
    let host = url.host_str().ok_or("Web image URL has no host")?;
    let suffix = suffix.trim_start_matches('.');
    if host == suffix || host.ends_with(&format!(".{suffix}")) {
        Ok(())
    } else {
        Err("Web image URL host is not approved".into())
    }
}

fn validate_asset_url(url: &Url) -> Result<(), String> {
    if url.scheme() != "https"
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Web image URL must be credential-free HTTPS".into());
    }
    Ok(())
}

async fn public_response(mut url: Url) -> Result<Response, String> {
    for redirect_count in 0..=MAX_DERIVED_REDIRECTS {
        validate_derived_url(&url)?;
        let host_str = url.host_str().ok_or("Derived web image URL has no host")?;
        let port = url
            .port_or_known_default()
            .ok_or("Derived web image URL has no port")?;
        let addresses: Vec<SocketAddr> = match url.host() {
            Some(Host::Ipv4(ip)) => vec![SocketAddr::from((ip, port))],
            Some(Host::Ipv6(ip)) => vec![SocketAddr::from((ip, port))],
            Some(Host::Domain(domain)) => tokio::net::lookup_host((domain, port))
                .await
                .map_err(|error| error.to_string())?
                .collect(),
            None => return Err("Derived web image URL has no host".into()),
        };
        if addresses.is_empty()
            || addresses
                .iter()
                .any(|address| !public_address(address.ip()))
        {
            return Err("Derived web image must resolve only to public addresses".into());
        }
        let mut builder = Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(20))
            .redirect(reqwest::redirect::Policy::none());
        if matches!(url.host(), Some(Host::Domain(_))) {
            builder = builder.resolve_to_addrs(host_str, &addresses);
        }
        let client = builder.build().map_err(|error| error.to_string())?;
        let response = client
            .get(url.clone())
            .header(USER_AGENT, USER_AGENT_VALUE)
            .header(
                ACCEPT,
                "image/webp,image/png,image/jpeg,image/bmp,image/tiff;q=0.9,*/*;q=0.5",
            )
            .header(ACCEPT_LANGUAGE, "zh-CN,zh;q=0.9,en;q=0.8")
            .header(ACCEPT_ENCODING, "identity")
            .send()
            .await
            .map_err(|error| error.without_url().to_string())?;
        if !response.status().is_redirection() {
            return response
                .error_for_status()
                .map_err(|error| error.without_url().to_string());
        }
        if redirect_count == MAX_DERIVED_REDIRECTS {
            return Err("Derived web image exceeded redirect limit".into());
        }
        let location = response
            .headers()
            .get(LOCATION)
            .and_then(|value| value.to_str().ok())
            .ok_or("Derived web image redirect has no location")?;
        url = url.join(location).map_err(|error| error.to_string())?;
    }
    unreachable!("the redirect loop always returns or reaches its limit")
}

async fn read_image_response(
    mut response: Response,
    max_bytes: usize,
) -> Result<(Url, mime::Mime, Vec<u8>), String> {
    if let Some(length) = response.content_length() {
        if length > max_bytes as u64 {
            return Err("Web image exceeds the size limit".into());
        }
    }
    let final_url = response.url().clone();
    let response_type = media_type::response_media_type(&response);
    let mut bytes = Vec::new();
    body::read_body_remainder(&mut response, &mut bytes, max_bytes).await?;
    let media_type = media_type::detect_image_media_type(response_type, &final_url, &bytes)
        .ok_or("Web resource is not an image")?;
    Ok((final_url, media_type, bytes))
}

fn validate_derived_url(url: &Url) -> Result<(), String> {
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Derived web image URL must use credential-free HTTP or HTTPS".into());
    }
    Ok(())
}

fn parse_url(raw_url: &str) -> Result<Url, String> {
    let url = Url::parse(raw_url).map_err(|error| error.to_string())?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("Web resource URL must use HTTP or HTTPS".into());
    }
    Ok(url)
}

#[cfg(test)]
mod tests;
