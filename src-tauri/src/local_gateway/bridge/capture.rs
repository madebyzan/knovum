use std::sync::Arc;

use axum::{
    body::Body,
    extract::State,
    http::{header, Request, StatusCode},
    response::Response,
};
use serde_json::json;

use super::super::{
    contracts::{GatewayAuditOperation, GatewayAuditOutcome},
    http_state::GatewayHttpState,
};
use super::http::{
    authenticate_bridge_token, error_response, extract_bridge_auth, extract_idempotency_key,
    json_response, map_domain_error, parse_json_body, record_bridge_audit, require_app_handle,
};
use crate::{
    foundation::{
        app_error::AppErrorCode,
        local_http::{stream_body_to_temp_file, DEFAULT_MAX_BODY_BYTES},
    },
    spaces::{
        assets::asset_directory,
        ingestion::{
            capture::{capture_binary_into_space, capture_into_space, preflight_binary_capture},
            contracts::{BinaryCaptureRequest, CaptureRequest},
            media_payload::MAX_STREAMED_CAPTURE_BYTES,
        },
    },
};

pub(super) async fn captures_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let header_key = extract_idempotency_key(request.headers());
    let auth = extract_bridge_auth(&state, &request);
    let (cors, client) = match authenticate_bridge_token(&state, auth).await {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    if !client.allows_capture() {
        record_bridge_audit(
            &state,
            &client,
            GatewayAuditOperation::Capture,
            None,
            GatewayAuditOutcome::Denied,
            Some("client access level is read_only"),
        )
        .await;
        return error_response(
            StatusCode::FORBIDDEN,
            "bridge-capture-forbidden",
            "Client access level does not allow capture",
            cors.as_deref(),
        );
    }

    let content_type = match request.headers().get(header::CONTENT_TYPE) {
        Some(raw) => match raw.to_str() {
            Ok(value) => value.to_owned(),
            Err(_) => {
                return error_response(
                    StatusCode::BAD_REQUEST,
                    "bridge-invalid-content-type",
                    "Invalid Content-Type header",
                    cors.as_deref(),
                );
            }
        },
        None => "application/json".to_owned(),
    };
    let parsed_mime = content_type.parse::<mime::Mime>().ok();
    if parsed_mime
        .as_ref()
        .is_some_and(|mime| mime.type_() == mime::MULTIPART)
    {
        return error_response(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "bridge-unsupported-media-type",
            "Upload raw binary bytes with the asset Content-Type instead of multipart/form-data",
            cors.as_deref(),
        );
    }

    let app = match require_app_handle(&state, cors.as_deref()) {
        Ok(app) => app,
        Err(response) => return *response,
    };
    let actor_id = format!("local_bridge:{}", client.id);
    let allowed = client.allowed_space_set();
    let result = if parsed_mime
        .as_ref()
        .is_some_and(|mime| mime.essence_str() == "application/json")
    {
        let mut payload: CaptureRequest =
            match parse_json_body(request, DEFAULT_MAX_BODY_BYTES).await {
                Ok(parsed) => parsed,
                Err((status, code, message)) => {
                    return error_response(status, code, &message, cors.as_deref());
                }
            };
        if payload
            .idempotency_key
            .as_deref()
            .is_none_or(|key| key.trim().is_empty())
        {
            payload.idempotency_key = header_key;
        }
        capture_into_space(app, &actor_id, allowed.as_ref(), payload).await
    } else {
        let binary_meta = parse_binary_capture_query(&request, &content_type, header_key);
        if let Err(error) =
            preflight_binary_capture(app, &actor_id, allowed.as_ref(), &binary_meta).await
        {
            let outcome = if error.code == AppErrorCode::Forbidden {
                GatewayAuditOutcome::Denied
            } else {
                GatewayAuditOutcome::Error
            };
            let (status, code, public_message) = map_domain_error(&error);
            record_bridge_audit(
                &state,
                &client,
                GatewayAuditOperation::Capture,
                binary_meta.space_id.as_deref(),
                outcome,
                Some(&error.message),
            )
            .await;
            return error_response(status, code, &public_message, cors.as_deref());
        }
        let app_handle = app.clone();
        let dir = match crate::foundation::blocking::run(move || asset_directory(&app_handle)).await
        {
            Ok(dir) => dir,
            Err(_) => {
                return error_response(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "bridge-storage-unavailable",
                    "Asset storage directory unavailable",
                    cors.as_deref(),
                );
            }
        };
        let streamed =
            match stream_body_to_temp_file(request, &dir, MAX_STREAMED_CAPTURE_BYTES).await {
                Ok(streamed) => streamed,
                Err(status) => {
                    let (code, msg) = match status {
                        StatusCode::PAYLOAD_TOO_LARGE => (
                            "bridge-payload-too-large",
                            "Binary capture exceeds 4 GiB streaming limit",
                        ),
                        StatusCode::INTERNAL_SERVER_ERROR => (
                            "bridge-storage-error",
                            "Unable to write binary capture payload to local storage",
                        ),
                        _ => (
                            "bridge-invalid-body",
                            "Binary capture payload is empty or interrupted",
                        ),
                    };
                    return error_response(status, code, msg, cors.as_deref());
                }
            };
        capture_binary_into_space(app, &actor_id, allowed.as_ref(), binary_meta, streamed).await
    };

    match result {
        Ok(outcome) => {
            record_bridge_audit(
                &state,
                &client,
                GatewayAuditOperation::Capture,
                Some(&outcome.space_id),
                if outcome.already_exists {
                    GatewayAuditOutcome::Deduplicated
                } else {
                    GatewayAuditOutcome::Ok
                },
                Some(&outcome.title),
            )
            .await;
            let status = if outcome.already_exists {
                StatusCode::OK
            } else {
                StatusCode::CREATED
            };
            json_response(status, json!(outcome), cors.as_deref())
        }
        Err(error) => {
            let outcome = if error.code == AppErrorCode::Forbidden {
                GatewayAuditOutcome::Denied
            } else {
                GatewayAuditOutcome::Error
            };
            let (status, code, public_message) = map_domain_error(&error);
            record_bridge_audit(
                &state,
                &client,
                GatewayAuditOperation::Capture,
                None,
                outcome,
                Some(&error.message),
            )
            .await;
            error_response(status, code, &public_message, cors.as_deref())
        }
    }
}

fn parse_binary_capture_query(
    request: &Request<Body>,
    content_type: &str,
    header_key: Option<String>,
) -> BinaryCaptureRequest {
    let mut space_id = None;
    let mut section_id = None;
    let mut title = None;
    let mut file_name = None;
    let mut idempotency_key = None;
    let mut tags = Vec::new();
    if let Some(raw) = request.uri().query() {
        for (key, value) in url::form_urlencoded::parse(raw.as_bytes()) {
            let trimmed = value.trim();
            if trimmed.is_empty() {
                continue;
            }
            match key.as_ref() {
                "spaceId" => space_id = Some(trimmed.to_owned()),
                "sectionId" => section_id = Some(trimmed.to_owned()),
                "title" => title = Some(trimmed.to_owned()),
                "fileName" => file_name = Some(trimmed.to_owned()),
                "idempotencyKey" => idempotency_key = Some(trimmed.to_owned()),
                "tags" => {
                    tags.extend(
                        trimmed
                            .split(',')
                            .map(str::trim)
                            .filter(|tag| !tag.is_empty())
                            .map(str::to_owned),
                    );
                }
                _ => {}
            }
        }
    }
    BinaryCaptureRequest {
        space_id,
        section_id,
        title,
        file_name,
        tags,
        idempotency_key: idempotency_key.or(header_key),
        content_type: content_type.to_owned(),
    }
}
