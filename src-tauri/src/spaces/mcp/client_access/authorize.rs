use std::{sync::Arc, time::Duration};

use axum::{
    extract::{Path, Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Redirect, Response},
};
use serde::Deserialize;
use tokio::time::Instant;

use super::{
    consent::{AuthorizationRequest, Decision},
    contracts::McpClientConsent,
    credentials,
    redirect::{self, host_label},
    scope::ClientScope,
    server::{ClientAccessServer, PendingCode},
    store::{self, Client},
};

const CODE_LIFETIME: Duration = Duration::from_secs(60);
const WAIT_POLL: Duration = Duration::from_secs(20);

#[derive(Deserialize)]
pub(super) struct AuthorizeQuery {
    response_type: Option<String>,
    client_id: Option<String>,
    redirect_uri: Option<String>,
    state: Option<String>,
    scope: Option<String>,
    code_challenge: Option<String>,
    code_challenge_method: Option<String>,
    resource: Option<String>,
}

struct Refusal {
    error: &'static str,
    description: &'static str,
}

/// Starts an authorization. The consent itself is shown inside Knovum; the browser only waits on
/// `/authorize/wait`, so no page a site could frame ever carries an approve control.
pub(super) async fn start(
    State(server): State<Arc<ClientAccessServer>>,
    Query(query): Query<AuthorizeQuery>,
) -> Response {
    let client = match registered_client(&server, &query).await {
        Ok(client) => client,
        Err(response) => return response,
    };
    let redirect_uri = query.redirect_uri.clone().unwrap_or_default();
    let request = match validate(&server, &client, &query) {
        Ok(request) => request,
        Err(refusal) => {
            return refuse(&server, &redirect_uri, query.state.as_deref(), &refusal);
        }
    };
    match open_consent(&server, &client, request).await {
        Ok(consent_id) => Redirect::to(&format!("/authorize/wait/{consent_id}")).into_response(),
        Err(error) => {
            log::error!("MCP client consent could not open: {error}");
            let refusal = Refusal {
                error: "server_error",
                description: "Knovum could not ask for consent",
            };
            refuse(&server, &redirect_uri, query.state.as_deref(), &refusal)
        }
    }
}

/// An unknown client or unregistered redirect URI is never redirected to (RFC 6749 §4.1.2.1).
async fn registered_client(
    server: &ClientAccessServer,
    query: &AuthorizeQuery,
) -> Result<Client, Response> {
    let client_id = query.client_id.as_deref().unwrap_or_default();
    let client = match store::load_client(&server.pool, client_id).await {
        Ok(Some(client)) => client,
        Ok(None) => return Err(bad_request("Unknown MCP client")),
        Err(error) => {
            log::error!("MCP client lookup failed: {error}");
            return Err(StatusCode::INTERNAL_SERVER_ERROR.into_response());
        }
    };
    let redirect_uri = query.redirect_uri.as_deref().unwrap_or_default();
    if !redirect::is_registered(&client.redirect_uris, redirect_uri) {
        return Err(bad_request(
            "redirect_uri is not registered for this client",
        ));
    }
    Ok(client)
}

fn validate(
    server: &ClientAccessServer,
    client: &Client,
    query: &AuthorizeQuery,
) -> Result<AuthorizationRequest, Refusal> {
    if query.response_type.as_deref() != Some("code") {
        return Err(Refusal {
            error: "unsupported_response_type",
            description: "Only the authorization code flow is supported",
        });
    }
    if query.code_challenge_method.as_deref() != Some("S256") {
        return Err(Refusal {
            error: "invalid_request",
            description: "PKCE with S256 is required",
        });
    }
    let code_challenge = query.code_challenge.clone().unwrap_or_default();
    if !credentials::is_pkce_value(&code_challenge) {
        return Err(Refusal {
            error: "invalid_request",
            description: "code_challenge is malformed",
        });
    }
    let Some(scope) = ClientScope::parse(query.scope.as_deref()) else {
        return Err(Refusal {
            error: "invalid_scope",
            description: "Requested scope is not supported",
        });
    };
    if !server.names_resource(query.resource.as_deref()) {
        return Err(Refusal {
            error: "invalid_target",
            description: "resource does not name this Knovum MCP server",
        });
    }
    Ok(AuthorizationRequest {
        client_id: client.id.clone(),
        redirect_uri: query.redirect_uri.clone().unwrap_or_default(),
        state: query.state.clone(),
        code_challenge,
        scope,
    })
}

async fn open_consent(
    server: &ClientAccessServer,
    client: &Client,
    request: AuthorizationRequest,
) -> Result<String, String> {
    let prompt = McpClientConsent {
        id: uuid::Uuid::new_v4().to_string(),
        client_name: client.name.clone(),
        redirect_host: host_label(&request.redirect_uri),
        write_requested: request.scope.can_write(),
        spaces: server.bridge.consent_spaces().await?,
    };
    let consent_id = prompt.id.clone();
    server.bridge.announce_consent(&prompt);
    server.consents.open(prompt, request);
    Ok(consent_id)
}

pub(super) async fn wait(
    State(server): State<Arc<ClientAccessServer>>,
    Path(consent_id): Path<String>,
) -> Response {
    let Some(mut waiting) = server.consents.waiting(&consent_id) else {
        return (
            StatusCode::NOT_FOUND,
            "This authorization request is no longer open.",
        )
            .into_response();
    };
    let deadline = (Instant::now() + WAIT_POLL).min(waiting.expires_at);
    let decided = tokio::time::timeout_at(deadline, async {
        waiting
            .decision
            .wait_for(Option::is_some)
            .await
            .ok()
            .and_then(|decision| decision.clone())
    })
    .await
    .ok()
    .flatten();
    if let Some(decision) = decided {
        return finish(&server, &consent_id, decision);
    }
    if Instant::now() >= waiting.expires_at {
        server.bridge.withdraw_consent(&consent_id);
        return finish(&server, &consent_id, Decision::Deny);
    }
    waiting_page()
}

fn finish(server: &ClientAccessServer, consent_id: &str, decision: Decision) -> Response {
    let Some(request) = server.consents.take(consent_id) else {
        return (
            StatusCode::NOT_FOUND,
            "This authorization request is no longer open.",
        )
            .into_response();
    };
    let Decision::Approve { space_id, scope } = decision else {
        let refusal = Refusal {
            error: "access_denied",
            description: "The request was declined in Knovum",
        };
        return refuse(
            server,
            &request.redirect_uri,
            request.state.as_deref(),
            &refusal,
        );
    };
    match issue_code(server, &request, space_id, scope) {
        Ok(location) => Redirect::to(&location).into_response(),
        Err(error) => {
            log::error!("MCP client authorization code could not be issued: {error}");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

fn issue_code(
    server: &ClientAccessServer,
    request: &AuthorizationRequest,
    space_id: String,
    scope: ClientScope,
) -> Result<String, String> {
    let code = credentials::new_secret()?;
    server.store_code(
        credentials::digest(&code),
        PendingCode {
            client_id: request.client_id.clone(),
            redirect_uri: request.redirect_uri.clone(),
            code_challenge: request.code_challenge.clone(),
            space_id,
            scope,
            expires_at: Instant::now() + CODE_LIFETIME,
        },
    );
    let mut parameters = vec![("code", code.as_str()), ("iss", server.issuer())];
    if let Some(state) = request.state.as_deref() {
        parameters.push(("state", state));
    }
    redirect::with_parameters(&request.redirect_uri, &parameters)
}

fn refuse(
    server: &ClientAccessServer,
    redirect_uri: &str,
    state: Option<&str>,
    refusal: &Refusal,
) -> Response {
    let mut parameters = vec![
        ("error", refusal.error),
        ("error_description", refusal.description),
        ("iss", server.issuer()),
    ];
    if let Some(state) = state {
        parameters.push(("state", state));
    }
    match redirect::with_parameters(redirect_uri, &parameters) {
        Ok(location) => Redirect::to(&location).into_response(),
        Err(_) => bad_request(refusal.description),
    }
}

fn bad_request(message: &'static str) -> Response {
    (StatusCode::BAD_REQUEST, message).into_response()
}

const WAITING_PAGE: &str = "<!doctype html><html><head><meta charset=\"utf-8\">\
<meta http-equiv=\"refresh\" content=\"0\"><title>Knovum</title></head>\
<body><p>Approve or decline this connection in Knovum.</p></body></html>";

fn waiting_page() -> Response {
    (
        [
            (header::CONTENT_TYPE, "text/html; charset=utf-8"),
            (header::CACHE_CONTROL, "no-store"),
            (
                header::CONTENT_SECURITY_POLICY,
                "default-src 'none'; frame-ancestors 'none'",
            ),
            (header::X_FRAME_OPTIONS, "DENY"),
            (header::REFERRER_POLICY, "no-referrer"),
        ],
        WAITING_PAGE,
    )
        .into_response()
}
