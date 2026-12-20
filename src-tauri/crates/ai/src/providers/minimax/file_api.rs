//! MiniMax's file API, which turns a finished task's `file_id` into a URL.
//!
//! The video query publishes a file id and nothing else, so the clip is fetched
//! through `GET /v1/files/retrieve`, whose body nests the file under `file`.

use serde_json::Value;

use super::response_status;
use crate::transport::{http_client, response, SecurityContext};
use knovum_foundation::app_error::AppResult;

pub(super) async fn download_url(
    ctx: &SecurityContext,
    api_key: &str,
    file_id: &str,
) -> AppResult<String> {
    let retrieval_response = http_client()
        .get(format!("{}/files/retrieve", super::endpoint(&ctx.endpoint)))
        .query(&[("file_id", file_id)])
        .bearer_auth(api_key)
        .send()
        .await
        .map_err(response::provider_error)?;
    let file_response: Value =
        response::read_json(retrieval_response, response::MAX_CONTROL_JSON_BYTES).await?;
    if let Some(rejection) =
        response_status::rejection(&file_response, "MiniMax file retrieval failed")
    {
        return Err(rejection);
    }
    file_response["file"]["download_url"]
        .as_str()
        .map(ToString::to_string)
        .ok_or_else(|| {
            response_status::unexpected("Missing download_url in MiniMax file retrieval")
        })
}
