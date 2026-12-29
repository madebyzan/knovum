use std::sync::LazyLock;
use std::time::Duration;

use knovum_foundation::cloud;
use reqwest::Method;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use url::Url;

use crate::foundation::app_error::{AppError, AppErrorCode, AppResult};

use super::contracts::{
    CloudAccountUser, CloudCampaign, CloudDesktopDevice, CloudEntitlements, CloudFeatureFlags,
};

const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_RESPONSE_BYTES: usize = 1024 * 1024;

static PROD_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    knovum_outbound_http::client::client_builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(REQUEST_TIMEOUT)
        .build()
        .expect("Knovum Cloud production HTTP client")
});

static LOOPBACK_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(REQUEST_TIMEOUT)
        .build()
        .expect("Knovum Cloud loopback HTTP client")
});

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AccountMeResponse {
    pub user: CloudAccountUser,
    pub entitlements: CloudEntitlements,
    pub devices: Vec<CloudDesktopDevice>,
    #[serde(default)]
    pub flags: CloudFeatureFlags,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct DesktopSessionResponse {
    pub access_token: String,
    pub device_id: String,
}

#[derive(Deserialize)]
struct CampaignsEnvelope {
    campaigns: Vec<CloudCampaign>,
}

pub(super) fn validate_cloud_url(raw_url: &str) -> AppResult<(&'static reqwest::Client, Url)> {
    let parsed =
        Url::parse(raw_url).map_err(|_| AppError::invalid("Knovum Cloud API URL is invalid."))?;
    let is_loopback = cloud::is_loopback_host(parsed.host_str());
    let scheme_ok = parsed.scheme() == "https" || (parsed.scheme() == "http" && is_loopback);
    if !scheme_ok
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err(AppError::invalid(
            "Knovum Cloud API URL must be a credential-free https:// URL (or localhost http:// for development).",
        ));
    }
    let client = if is_loopback {
        &*LOOPBACK_CLIENT
    } else {
        &*PROD_CLIENT
    };
    Ok((client, parsed))
}

pub(super) fn parse_error_message(status: u16, body: &[u8]) -> String {
    if let Ok(value) = serde_json::from_slice::<serde_json::Value>(body) {
        let message = value
            .get("error")
            .and_then(|err| err.get("message").and_then(serde_json::Value::as_str))
            .or_else(|| value.get("message").and_then(serde_json::Value::as_str));
        if let Some(text) = message.map(str::trim).filter(|text| !text.is_empty()) {
            return text.to_owned();
        }
    }
    format!("Knovum Cloud returned HTTP {status}.")
}

pub(super) fn validate_device_id(device_id: &str) -> AppResult<&str> {
    let trimmed = device_id.trim();
    if trimmed.is_empty()
        || trimmed.len() > 128
        || !trimmed
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return Err(AppError::invalid("Device identifier is invalid."));
    }
    Ok(trimmed)
}

pub(super) async fn read_bounded_bytes(mut response: reqwest::Response) -> AppResult<Vec<u8>> {
    if response
        .content_length()
        .is_some_and(|len| len > MAX_RESPONSE_BYTES as u64)
    {
        return Err(AppError::new(
            AppErrorCode::InvalidResponse,
            "Knovum Cloud response exceeded size limit.",
        ));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))?
    {
        if body.len().saturating_add(chunk.len()) > MAX_RESPONSE_BYTES {
            return Err(AppError::new(
                AppErrorCode::InvalidResponse,
                "Knovum Cloud response exceeded size limit.",
            ));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

pub(super) fn map_http_error(status: u16, body: &[u8]) -> AppError {
    let code = match status {
        401 => AppErrorCode::Forbidden,
        400 | 422 => AppErrorCode::InvalidRequest,
        _ => AppErrorCode::ProviderRequestFailed,
    };
    AppError::new(code, parse_error_message(status, body))
}

async fn send_json<B: Serialize, T: DeserializeOwned>(
    method: Method,
    path: &str,
    bearer_token: Option<&str>,
    body: Option<&B>,
) -> AppResult<T> {
    let (client, url) = validate_cloud_url(&cloud::api_endpoint(path))?;
    let mut request = client.request(method, url);
    if let Some(token) = bearer_token {
        request = request.bearer_auth(token);
    }
    if let Some(payload) = body {
        request = request.json(payload);
    }
    let response = request.send().await.map_err(|error| {
        AppError::new(
            AppErrorCode::ProviderRequestFailed,
            format!("Could not reach Knovum Cloud: {}", error.without_url()),
        )
    })?;
    let status = response.status();
    let bytes = read_bounded_bytes(response).await?;
    if !status.is_success() {
        return Err(map_http_error(status.as_u16(), &bytes));
    }
    serde_json::from_slice(&bytes)
        .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))
}

pub(super) async fn fetch_account_me(token: &str) -> AppResult<AccountMeResponse> {
    send_json::<(), AccountMeResponse>(Method::GET, "/v1/auth/me", Some(token), None).await
}

pub(super) async fn refresh_session(token: &str) -> AppResult<()> {
    #[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    struct Payload<'a> {
        app_version: &'a str,
    }
    let _: serde_json::Value = send_json(
        Method::POST,
        "/v1/auth/desktop/refresh",
        Some(token),
        Some(&Payload {
            app_version: env!("CARGO_PKG_VERSION"),
        }),
    )
    .await?;
    Ok(())
}

pub(super) async fn exchange_auth_code(
    code: &str,
    code_verifier: &str,
) -> AppResult<DesktopSessionResponse> {
    #[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    struct Payload<'a> {
        code: &'a str,
        code_verifier: &'a str,
        app_version: &'static str,
    }
    send_json(
        Method::POST,
        "/v1/auth/desktop/exchange",
        None,
        Some(&Payload {
            code: code.trim(),
            code_verifier,
            app_version: env!("CARGO_PKG_VERSION"),
        }),
    )
    .await
}

pub(super) async fn revoke_device(token: &str, device_id: &str) -> AppResult<()> {
    let device_id = validate_device_id(device_id)?;
    let (client, mut url) = validate_cloud_url(&cloud::api_endpoint("/v1/auth/devices"))?;
    url.path_segments_mut()
        .map_err(|_| AppError::invalid("Knovum Cloud API URL is invalid."))?
        .push(device_id);
    let response = client
        .delete(url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|error| {
            AppError::new(
                AppErrorCode::ProviderRequestFailed,
                format!("Could not reach Knovum Cloud: {}", error.without_url()),
            )
        })?;
    if response.status().is_success() || response.status().as_u16() == 404 {
        return Ok(());
    }
    let status = response.status().as_u16();
    let bytes = read_bounded_bytes(response).await.unwrap_or_default();
    Err(map_http_error(status, &bytes))
}

pub(super) async fn fetch_active_campaigns(tier: Option<&str>) -> Vec<CloudCampaign> {
    let Ok((client, mut url)) = validate_cloud_url(&cloud::api_endpoint("/v1/campaigns")) else {
        return Vec::new();
    };
    {
        let mut pairs = url.query_pairs_mut();
        pairs.append_pair("surface", "desktop");
        pairs.append_pair("appVersion", env!("CARGO_PKG_VERSION"));
        if let Some(value) = tier.map(str::trim).filter(|value| !value.is_empty()) {
            pairs.append_pair("tier", value);
        }
    }
    let Ok(response) = client.get(url).send().await else {
        return Vec::new();
    };
    if !response.status().is_success() {
        return Vec::new();
    }
    let Ok(bytes) = read_bounded_bytes(response).await else {
        return Vec::new();
    };
    serde_json::from_slice::<CampaignsEnvelope>(&bytes)
        .map(|envelope| envelope.campaigns)
        .unwrap_or_default()
}
