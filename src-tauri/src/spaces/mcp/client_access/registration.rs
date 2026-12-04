use std::sync::Arc;

use axum::{
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;
use serde_json::json;

use super::{
    redirect::is_loopback_redirect,
    server::ClientAccessServer,
    store::{self, Client},
};

const MAX_REDIRECT_URIS: usize = 8;
const MAX_CLIENT_NAME_CHARS: usize = 80;
const UNNAMED_CLIENT: &str = "MCP client";

#[derive(Deserialize)]
pub(super) struct RegistrationRequest {
    #[serde(default)]
    client_name: Option<String>,
    #[serde(default)]
    redirect_uris: Vec<String>,
    #[serde(default)]
    grant_types: Option<Vec<String>>,
    #[serde(default)]
    token_endpoint_auth_method: Option<String>,
}

pub(super) async fn register(
    State(server): State<Arc<ClientAccessServer>>,
    Json(request): Json<RegistrationRequest>,
) -> Response {
    if let Err(error) = validate(&request) {
        return error.into_response();
    }
    let client = Client {
        id: uuid::Uuid::new_v4().to_string(),
        name: client_name(request.client_name.as_deref()),
        redirect_uris: request.redirect_uris,
    };
    let stored = match crate::foundation::clock::unix_time_millis() {
        Ok(now) => store::insert_client(&server.pool, &client, now).await,
        Err(error) => Err(error),
    };
    if let Err(error) = stored {
        log::error!("MCP client registration failed: {error}");
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    }
    let body = json!({
        "client_id": client.id,
        "client_name": client.name,
        "redirect_uris": client.redirect_uris,
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",
    });
    (StatusCode::CREATED, Json(body)).into_response()
}

fn validate(request: &RegistrationRequest) -> Result<(), Rejection> {
    if request.redirect_uris.is_empty() || request.redirect_uris.len() > MAX_REDIRECT_URIS {
        return Err(Rejection(
            "invalid_redirect_uri",
            "Register one or more loopback redirect URIs",
        ));
    }
    if !request
        .redirect_uris
        .iter()
        .all(|uri| is_loopback_redirect(uri))
    {
        return Err(Rejection(
            "invalid_redirect_uri",
            "Knovum accepts only http loopback redirect URIs",
        ));
    }
    let public_client = request
        .token_endpoint_auth_method
        .as_deref()
        .is_none_or(|method| method == "none");
    if !public_client {
        return Err(Rejection(
            "invalid_client_metadata",
            "Knovum registers public clients only",
        ));
    }
    let supported_grants = request.grant_types.as_deref().is_none_or(|grants| {
        grants
            .iter()
            .all(|grant| grant == "authorization_code" || grant == "refresh_token")
    });
    if !supported_grants {
        return Err(Rejection(
            "invalid_client_metadata",
            "Knovum supports authorization_code and refresh_token grants",
        ));
    }
    Ok(())
}

/// The name is shown in the consent dialog, so it is trimmed to a short line of visible text.
fn client_name(requested: Option<&str>) -> String {
    let visible: String = requested
        .unwrap_or_default()
        .chars()
        .filter(|character| !character.is_control())
        .take(MAX_CLIENT_NAME_CHARS)
        .collect();
    let trimmed = visible.trim();
    if trimmed.is_empty() {
        UNNAMED_CLIENT.to_owned()
    } else {
        trimmed.to_owned()
    }
}

struct Rejection(&'static str, &'static str);

impl IntoResponse for Rejection {
    fn into_response(self) -> Response {
        let Rejection(error, description) = self;
        let body = json!({ "error": error, "error_description": description });
        (StatusCode::BAD_REQUEST, Json(body)).into_response()
    }
}
