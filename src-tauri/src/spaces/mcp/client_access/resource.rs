use std::sync::Arc;

use axum::{
    body::Body,
    extract::State,
    http::{header, HeaderMap, Request, StatusCode},
    response::{IntoResponse, Response},
};

use super::{
    credentials,
    scope::READ_SCOPE,
    server::ClientAccessServer,
    store::{self, AccessBinding},
};

pub(super) async fn serve(
    State(server): State<Arc<ClientAccessServer>>,
    request: Request<Body>,
) -> Response {
    let Some(token) = bearer_token(request.headers()) else {
        return challenge(&server, None);
    };
    match authenticate(&server, token).await {
        Ok(Some(binding)) => server.bridge.serve(&binding, request).await,
        Ok(None) => challenge(&server, Some("invalid_token")),
        Err(error) => {
            log::error!("MCP client authentication failed: {error}");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

fn bearer_token(headers: &HeaderMap) -> Option<&str> {
    let value = headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    let (scheme, token) = value.split_once(' ')?;
    if scheme.eq_ignore_ascii_case("bearer") && !token.is_empty() {
        Some(token)
    } else {
        None
    }
}

/// A token whose Run was cancelled in the Task Center ends its authorization here.
async fn authenticate(
    server: &ClientAccessServer,
    token: &str,
) -> Result<Option<AccessBinding>, String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let Some(binding) = store::find_access(&server.pool, &credentials::digest(token), now).await?
    else {
        return Ok(None);
    };
    if binding.authorization.resource != server.resource() {
        return Ok(None);
    }
    if !server
        .bridge
        .is_run_open(&binding.authorization.run_id)
        .await?
    {
        server.revoke(&binding.authorization.id).await?;
        return Ok(None);
    }
    store::record_use(&server.pool, &binding.authorization.id, now).await?;
    Ok(Some(binding))
}

/// RFC 9728 §5.1: the challenge points the client at the resource metadata so it can discover
/// the authorization server, and asks for the least privilege.
fn challenge(server: &ClientAccessServer, error: Option<&str>) -> Response {
    let mut value = format!(
        "Bearer resource_metadata=\"{}\", scope=\"{READ_SCOPE}\"",
        server.protected_resource_metadata()
    );
    if let Some(error) = error {
        value.push_str(&format!(", error=\"{error}\""));
    }
    (
        StatusCode::UNAUTHORIZED,
        [(header::WWW_AUTHENTICATE, value)],
    )
        .into_response()
}
