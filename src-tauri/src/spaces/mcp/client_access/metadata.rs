use std::sync::Arc;

use axum::{extract::State, Json};
use serde_json::{json, Value};

use super::{scope::SUPPORTED_SCOPES, server::ClientAccessServer};

pub(super) async fn protected_resource(
    State(server): State<Arc<ClientAccessServer>>,
) -> Json<Value> {
    Json(json!({
        "resource": server.resource(),
        "authorization_servers": [server.issuer()],
        "scopes_supported": SUPPORTED_SCOPES,
        "bearer_methods_supported": ["header"],
        "resource_name": "Knovum",
    }))
}

pub(super) async fn authorization_server(
    State(server): State<Arc<ClientAccessServer>>,
) -> Json<Value> {
    Json(json!({
        "issuer": server.issuer(),
        "authorization_endpoint": server.endpoint("/authorize"),
        "token_endpoint": server.endpoint("/token"),
        "registration_endpoint": server.endpoint("/register"),
        "scopes_supported": SUPPORTED_SCOPES,
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": ["none"],
        "authorization_response_iss_parameter_supported": true,
    }))
}
