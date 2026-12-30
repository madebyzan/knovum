use std::{collections::HashMap, sync::Arc, time::Duration};

use axum::{
    body::Body,
    extract::State,
    http::{header, HeaderValue, Request, StatusCode},
    response::Response,
    routing::{get, post},
    Router,
};
use serde::Deserialize;
use serde_json::json;
use tauri::Manager;

use super::{
    super::{
        contracts::LocalGatewayChangeKind,
        credentials,
        http_state::{emit_gateway_change, GatewayHttpState},
        oauth::contracts::{build_redirect_url, EnqueueAuthorizationInput, WaitOutcome},
        WindowFocusHook,
    },
    html::{error_html, handoff_html},
    protocol::{
        apply_no_store_headers, issuer_url, json_no_store, oauth_error,
        redirect_uri_matches_registered, resource_matches, status_response, suggest_access_level,
        validate_pkce_challenge, verify_deny_origin_envelope, OAUTH_AUTHORIZE_PATH,
        OAUTH_AUTHORIZE_WAIT_PATH,
    },
    registrations::load_registration,
};
use crate::foundation::local_http::{
    check_origin, read_bounded_body, validate_host, OriginPolicy, OriginVerdict,
};

const WAIT_POLL_SLICE: Duration = Duration::from_secs(25);
const MAX_WAIT_BODY_BYTES: usize = 4 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WaitPayload {
    request_id: String,
    wait_token: String,
}

pub(in crate::local_gateway) fn router() -> Router<Arc<GatewayHttpState>> {
    Router::new()
        .route(OAUTH_AUTHORIZE_PATH, get(authorize_page))
        .route(OAUTH_AUTHORIZE_WAIT_PATH, post(wait_for_decision))
}

async fn authorize_page(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    if let Err(status) = verify_deny_origin_envelope(&state, &request) {
        return status_response(status);
    }
    let query: HashMap<String, String> = request
        .uri()
        .query()
        .map(|raw| {
            url::form_urlencoded::parse(raw.as_bytes())
                .map(|(k, v)| (k.into_owned(), v.into_owned()))
                .collect()
        })
        .unwrap_or_default();

    let (Some(client_id), Some(redirect_uri)) = (query.get("client_id"), query.get("redirect_uri"))
    else {
        return error_html(
            StatusCode::BAD_REQUEST,
            "Invalid authorization request",
            "Missing client_id or redirect_uri.",
        );
    };
    let registration = match load_registration(&state.pool, client_id).await {
        Ok(Some(reg)) => reg,
        Ok(None) => {
            return error_html(
                StatusCode::BAD_REQUEST,
                "Unknown client",
                "This MCP client registration was not found. Retry signing in from your client.",
            );
        }
        Err(_) => {
            return error_html(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Authorization unavailable",
                "Knovum could not load the client registration.",
            );
        }
    };
    if !redirect_uri_matches_registered(redirect_uri, &registration.redirect_uris) {
        return error_html(
            StatusCode::BAD_REQUEST,
            "Invalid redirect URI",
            "The requested callback URL does not match this client's registered loopback URI.",
        );
    }

    let state_param = query.get("state").map(String::as_str);
    if query.get("response_type").map(String::as_str) != Some("code") {
        return redirect_with_error(
            redirect_uri,
            "unsupported_response_type",
            "Only response_type=code is supported",
            state_param,
        );
    }
    let Some(code_challenge) = query.get("code_challenge") else {
        return redirect_with_error(
            redirect_uri,
            "invalid_request",
            "PKCE code_challenge is required",
            state_param,
        );
    };
    if query.get("code_challenge_method").map(String::as_str) != Some("S256")
        || !validate_pkce_challenge(code_challenge)
    {
        return redirect_with_error(
            redirect_uri,
            "invalid_request",
            "PKCE S256 code_challenge is required",
            state_param,
        );
    }
    let resource = query
        .get("resource")
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    if resource
        .as_deref()
        .is_some_and(|presented| !resource_matches(presented, &state, false))
    {
        return redirect_with_error(
            redirect_uri,
            "invalid_request",
            "Requested resource does not match Knovum MCP endpoint",
            state_param,
        );
    }

    let existing = credentials::load_client_by_oauth_id(&state.pool, &registration.oauth_client_id)
        .await
        .ok()
        .flatten();
    let suggested_access_level = suggest_access_level(
        query.get("scope").map(String::as_str),
        existing.as_ref().map(|client| client.access_level),
    );
    let Ok(now) = crate::foundation::clock::unix_time_millis() else {
        return redirect_with_error(
            redirect_uri,
            "server_error",
            "System clock unavailable",
            state_param,
        );
    };
    let enqueued = match state.oauth_flow.enqueue_authorization(
        EnqueueAuthorizationInput {
            oauth_client_id: registration.oauth_client_id,
            client_name: registration.client_name.clone(),
            redirect_uri: redirect_uri.clone(),
            state: state_param.map(str::to_owned),
            code_challenge: code_challenge.clone(),
            resource,
            suggested_access_level,
            existing_client_id: existing.as_ref().map(|c| c.id.clone()),
            existing_client_name: existing.as_ref().map(|c| c.name.clone()),
            existing_allowed_space_ids: existing.and_then(|c| c.allowed_space_ids),
        },
        now,
    ) {
        Ok(enqueued) => enqueued,
        Err(_) => {
            return redirect_with_error(
                redirect_uri,
                "temporarily_unavailable",
                "Too many pending authorization requests in Knovum",
                state_param,
            );
        }
    };

    if let Some(app) = state.app.as_ref() {
        if let Some(hook) = app.try_state::<WindowFocusHook>() {
            let _ = (hook.0)(app);
        }
    }
    emit_gateway_change(
        state.app.as_ref(),
        LocalGatewayChangeKind::OAuthPending,
        Some(registration.client_name.clone()),
    );
    handoff_html(
        &registration.client_name,
        &enqueued.request_id,
        &enqueued.wait_token,
    )
}

async fn wait_for_decision(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let expected_origin = issuer_url(&state);
    if matches!(
        check_origin(&request, &OriginPolicy::AllowExact(&expected_origin)),
        OriginVerdict::Rejected
    ) || !validate_host(&request, &state.expected_host)
    {
        let mut resp = Response::new(Body::empty());
        *resp.status_mut() = StatusCode::FORBIDDEN;
        return resp;
    }
    let bytes = match read_bounded_body(request, MAX_WAIT_BODY_BYTES).await {
        Ok(bytes) => bytes,
        Err(status) => return oauth_error(status, "invalid_request", "Invalid wait payload"),
    };
    let payload: WaitPayload = match serde_json::from_slice(&bytes) {
        Ok(payload) => payload,
        Err(_) => {
            return oauth_error(
                StatusCode::BAD_REQUEST,
                "invalid_request",
                "Malformed wait payload",
            );
        }
    };
    match state
        .oauth_flow
        .wait_for_outcome(&payload.request_id, &payload.wait_token, WAIT_POLL_SLICE)
        .await
    {
        WaitOutcome::Pending => json_no_store(StatusCode::OK, json!({ "status": "pending" })),
        WaitOutcome::Complete { redirect_url } => json_no_store(
            StatusCode::OK,
            json!({ "status": "complete", "redirectUrl": redirect_url }),
        ),
        WaitOutcome::Expired => json_no_store(StatusCode::OK, json!({ "status": "expired" })),
    }
}

fn redirect_with_error(
    redirect_uri: &str,
    error: &str,
    description: &str,
    state: Option<&str>,
) -> Response {
    let Ok(target) = build_redirect_url(
        redirect_uri,
        &[("error", error), ("error_description", description)],
        state,
    ) else {
        return error_html(StatusCode::BAD_REQUEST, "Authorization error", description);
    };
    let mut response = Response::new(Body::empty());
    *response.status_mut() = StatusCode::FOUND;
    if let Ok(location) = HeaderValue::from_str(&target) {
        response.headers_mut().insert(header::LOCATION, location);
    }
    apply_no_store_headers(&mut response);
    response
}
