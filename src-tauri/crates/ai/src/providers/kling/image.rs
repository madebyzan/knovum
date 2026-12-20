use futures::future::BoxFuture;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use super::{image_task, omni_family, picture_value};
use crate::{
    contracts::{
        GeneratedImage, ImageGenerationCapability, ImageGenerationInput, ImageInputMode, MediaForm,
    },
    transport::{http_client, response, SecurityContext},
};
use knovum_foundation_core::app_error::{AppError, AppResult};

/// Kling's `/v1/images` tasks, which are asynchronous: a create returns a task id
/// that `image_task` polls on the same path.
pub struct KlingImageAdapter;

impl ImageGenerationCapability for KlingImageAdapter {
    fn reference_forms(&self) -> &'static [MediaForm] {
        // Both picture fields take a URL the vendor fetches, or the pixels as raw
        // Base64 in the body, so inline is the fallback rather than the only form.
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let (path, body) = create_request(&ctx.model, req)?;
            let submit = http_client()
                .post(format!(
                    "{}/v1/images/{path}",
                    ctx.endpoint.trim_end_matches('/')
                ))
                .bearer_auth(super::auth::bearer_token(ctx.require_api_key()?)?)
                .json(&body)
                .send();
            let submission_response = tokio::select! {
                _ = cancellation.cancelled() => {
                    return Err(AppError::cancelled("Image generation was cancelled"));
                }
                sent = submit => sent.map_err(response::provider_error)?,
            };
            if !submission_response.status().is_success() {
                let error_text = response::read_text(submission_response).await?;
                return Err(AppError::new(
                    knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
                    error_text,
                ));
            }

            let submission: Value =
                response::read_json(submission_response, response::MAX_CONTROL_JSON_BYTES).await?;
            if submission["code"].as_i64().unwrap_or_default() != 0 {
                return Err(AppError::new(
                    knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
                    submission["message"]
                        .as_str()
                        .unwrap_or("Kling image submission failed"),
                ));
            }
            let task_id = submission["data"]["task_id"]
                .as_str()
                .ok_or_else(|| {
                    AppError::new(
                        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
                        "Missing task_id in Kling image generation response",
                    )
                })?
                .to_string();

            // The create path is also the query path, so the same name polls it.
            let image_bytes = tokio::select! {
                _ = cancellation.cancelled() => {
                    return Err(AppError::cancelled("Image generation was cancelled"));
                }
                generated = image_task::poll(ctx, path, &task_id) => generated?,
            };
            Ok(GeneratedImage {
                bytes: image_bytes,
                provider: "kling".to_string(),
                model: ctx.model.clone(),
                revised_prompt: None,
            })
        })
    }
}

/// The `/v1/images` path that takes this request.
///
/// The omni family reads a list of pictures from `omni-image`; the classic image
/// models take one picture in `image` on `images/generations`. Which identifier
/// each path accepts is published in its `model_name` enum, so the family selects
/// the path and the catalog decides what the model can be asked to do.
fn create_request(model: &str, request: &ImageGenerationInput) -> AppResult<(&'static str, Value)> {
    if omni_family(model) {
        return Ok(("omni-image", omni_body(model, request)?));
    }
    Ok(("generations", classic_body(model, request)?))
}

fn classic_body(model: &str, request: &ImageGenerationInput) -> AppResult<Value> {
    let mut body = json!({ "model_name": model, "prompt": request.prompt, "n": 1 });
    with_frame(request, &mut body);
    match request.references.as_slice() {
        [] => {}
        [reference] => body["image"] = json!(picture_value(reference)?),
        // `generations` publishes one picture field, so a second reference could
        // only reach the model by dropping the first.
        [_, ..] => {
            let mode = ImageInputMode::of(request.references.len());
            return Err(AppError::capability_not_supported(model, mode.label()));
        }
    }
    Ok(body)
}

fn omni_body(model: &str, request: &ImageGenerationInput) -> AppResult<Value> {
    let mut body = json!({
        "model_name": model,
        "prompt": omni_prompt(request),
        "n": 1,
        "result_type": "single",
    });
    with_frame(request, &mut body);
    if !request.references.is_empty() {
        let mut image_list = Vec::with_capacity(request.references.len());
        for reference in &request.references {
            image_list.push(json!({ "image": picture_value(reference)? }));
        }
        body["image_list"] = json!(image_list);
    }
    Ok(body)
}

/// A requested frame is a field both paths honour; no frame means the attached
/// picture decides it, which is what the API does when the field is absent.
fn with_frame(request: &ImageGenerationInput, body: &mut Value) {
    if let Some(aspect_ratio) = request.aspect_ratio {
        body["aspect_ratio"] = json!(aspect_ratio.as_str());
    }
}

/// The omni models address their pictures from inside the prompt, so a request
/// that carries pictures names each position it is answering from.
fn omni_prompt(request: &ImageGenerationInput) -> String {
    if request.references.is_empty() {
        return request.prompt.clone();
    }
    let positions = (1..=request.references.len())
        .map(|position| format!("<<<image_{position}>>>"))
        .collect::<Vec<_>>()
        .join(", ");
    format!("In {positions}, {}", request.prompt)
}

#[cfg(test)]
#[path = "tests/image.rs"]
mod tests;
