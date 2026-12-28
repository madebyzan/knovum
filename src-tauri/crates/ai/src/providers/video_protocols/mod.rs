//! High-frequency direct BYOK video generation wire adapters (`DashScope Wan`, `ModelArk Seedance`,
//! `MiniMax Hailuo/H3`, `xAI Grok Imagine Video`).

mod ark;
mod dashscope;
mod minimax;
mod xai;

pub use ark::ArkVideoAdapter;
pub use dashscope::DashscopeVideoAdapter;
pub use minimax::MinimaxVideoAdapter;
pub use xai::XaiVideoAdapter;

use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION};
use serde_json::Value;

use crate::{
    contracts::{MediaReference, VideoAspectRatio},
    transport::{http_client, response, validate_endpoint, SecurityContext},
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};
use knovum_outbound_http::public_network::same_origin;

const MAX_TASK_ID_BYTES: usize = 512;

pub(super) fn origin_root(endpoint: &str) -> AppResult<String> {
    let parsed = validate_endpoint(endpoint)?;
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(AppError::invalid(
            "AI endpoint cannot contain a query or fragment",
        ));
    }
    Ok(parsed.origin().ascii_serialization())
}

pub(super) fn base_url(endpoint: &str) -> AppResult<String> {
    let parsed = validate_endpoint(endpoint)?;
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(AppError::invalid(
            "AI endpoint cannot contain a query or fragment",
        ));
    }
    Ok(parsed.as_str().trim_end_matches('/').to_owned())
}

pub(super) fn validate_task_id(id: &str) -> AppResult<()> {
    if id.is_empty()
        || id.len() > MAX_TASK_ID_BYTES
        || matches!(id, "." | "..")
        || !id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    {
        return Err(AppError::new(
            AppErrorCode::InvalidResponse,
            "Video provider returned an invalid task identifier",
        ));
    }
    Ok(())
}

pub(super) fn reference_uri(reference: &MediaReference) -> AppResult<String> {
    Ok(reference.as_location().to_owned())
}

pub(super) fn dashscope_size(
    aspect_ratio: VideoAspectRatio,
    resolution: Option<&str>,
) -> &'static str {
    let tier = resolution.unwrap_or("720p").trim().to_ascii_lowercase();
    match (tier.as_str(), aspect_ratio) {
        ("480p", VideoAspectRatio::Widescreen) => "832*480",
        ("480p", VideoAspectRatio::Vertical) => "480*832",
        ("480p", VideoAspectRatio::Square) => "624*624",
        ("480p", VideoAspectRatio::Standard) => "720*540",
        ("480p", VideoAspectRatio::ClassicPortrait) => "540*720",
        ("1080p", VideoAspectRatio::Widescreen) => "1920*1080",
        ("1080p", VideoAspectRatio::Vertical) => "1080*1920",
        ("1080p", VideoAspectRatio::Square) => "1440*1440",
        ("1080p", VideoAspectRatio::Standard) => "1632*1248",
        ("1080p", VideoAspectRatio::ClassicPortrait) => "1248*1632",
        (_, VideoAspectRatio::Widescreen) => "1280*720",
        (_, VideoAspectRatio::Vertical) => "720*1280",
        (_, VideoAspectRatio::Square) => "960*960",
        (_, VideoAspectRatio::Standard) => "1088*832",
        (_, VideoAspectRatio::ClassicPortrait) => "832*1088",
    }
}

pub(super) async fn post_json(
    url: &str,
    api_key: &str,
    extra_headers: &[(&str, &str)],
    body: &Value,
) -> AppResult<Value> {
    let mut builder = http_client().post(url).bearer_auth(api_key).json(body);
    for (name, value) in extra_headers {
        builder = builder.header(*name, *value);
    }
    let reply = builder.send().await.map_err(response::provider_error)?;
    if !reply.status().is_success() {
        return Err(AppError::new(
            AppErrorCode::ProviderRequestFailed,
            response::read_text(reply).await?,
        ));
    }
    response::read_json(reply, response::MAX_CONTROL_JSON_BYTES).await
}

pub(super) async fn get_json(url: &str, api_key: &str) -> AppResult<Value> {
    let reply = http_client()
        .get(url)
        .bearer_auth(api_key)
        .send()
        .await
        .map_err(response::provider_error)?;
    if !reply.status().is_success() {
        return Err(AppError::new(
            AppErrorCode::ProviderRequestFailed,
            response::read_text(reply).await?,
        ));
    }
    response::read_json(reply, response::MAX_CONTROL_JSON_BYTES).await
}

pub(super) fn same_origin_bearer_headers(
    ctx: &SecurityContext,
    url: &reqwest::Url,
) -> AppResult<HeaderMap> {
    let mut headers = HeaderMap::new();
    if same_origin(url, &validate_endpoint(&ctx.endpoint)?) {
        let token = format!("Bearer {}", ctx.require_api_key()?);
        headers.insert(
            AUTHORIZATION,
            HeaderValue::from_str(&token).map_err(|_| {
                AppError::invalid("AI provider API key is not a valid request header")
            })?,
        );
    }
    Ok(headers)
}

#[cfg(test)]
mod tests;
