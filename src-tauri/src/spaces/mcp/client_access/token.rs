use std::{sync::Arc, time::Duration};

use axum::{
    extract::State,
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    Form, Json,
};
use oauth2::{
    basic::{BasicErrorResponseType, BasicTokenResponse, BasicTokenType},
    AccessToken, EmptyExtraTokenFields, RefreshToken, Scope, StandardErrorResponse,
};
use serde::Deserialize;
use tokio::time::Instant;

use super::{
    credentials,
    scope::ClientScope,
    server::ClientAccessServer,
    store::{self, Authorization, IssuedTokens, NewAuthorization},
};

const ACCESS_TOKEN_LIFETIME: Duration = Duration::from_secs(60 * 60);
const REFRESH_TOKEN_LIFETIME: Duration = Duration::from_secs(30 * 24 * 60 * 60);

#[derive(Deserialize)]
pub(super) struct TokenRequest {
    grant_type: String,
    client_id: Option<String>,
    code: Option<String>,
    redirect_uri: Option<String>,
    code_verifier: Option<String>,
    refresh_token: Option<String>,
    resource: Option<String>,
    scope: Option<String>,
}

pub(super) struct TokenError {
    status: StatusCode,
    body: StandardErrorResponse<BasicErrorResponseType>,
}

impl TokenError {
    fn new(kind: BasicErrorResponseType, description: &str) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            body: StandardErrorResponse::new(kind, Some(description.to_owned()), None),
        }
    }

    fn invalid_grant() -> Self {
        Self::new(
            BasicErrorResponseType::InvalidGrant,
            "The grant is invalid, expired or was issued to another client",
        )
    }

    fn invalid_target() -> Self {
        Self::new(
            BasicErrorResponseType::Extension("invalid_target".into()),
            "resource does not name this Knovum MCP server",
        )
    }

    fn server(error: String) -> Self {
        log::error!("MCP client token request failed: {error}");
        Self {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            body: StandardErrorResponse::new(
                BasicErrorResponseType::Extension("server_error".into()),
                None,
                None,
            ),
        }
    }
}

pub(super) async fn exchange(
    State(server): State<Arc<ClientAccessServer>>,
    Form(request): Form<TokenRequest>,
) -> Response {
    let issued = match request.grant_type.as_str() {
        "authorization_code" => redeem_code(&server, &request).await,
        "refresh_token" => refresh(&server, &request).await,
        _ => Err(TokenError::new(
            BasicErrorResponseType::UnsupportedGrantType,
            "Use authorization_code or refresh_token",
        )),
    };
    let no_store = [
        (header::CACHE_CONTROL, "no-store"),
        (header::PRAGMA, "no-cache"),
    ];
    match issued {
        Ok(tokens) => (no_store, Json(tokens)).into_response(),
        Err(error) => (error.status, no_store, Json(error.body)).into_response(),
    }
}

async fn redeem_code(
    server: &ClientAccessServer,
    request: &TokenRequest,
) -> Result<BasicTokenResponse, TokenError> {
    let client_id = required(request.client_id.as_deref(), "client_id")?;
    let code = required(request.code.as_deref(), "code")?;
    let verifier = required(request.code_verifier.as_deref(), "code_verifier")?;
    let redirect_uri = required(request.redirect_uri.as_deref(), "redirect_uri")?;
    let pending = server
        .take_code(&credentials::digest(code))
        .ok_or_else(TokenError::invalid_grant)?;
    let redeemable = pending.expires_at > Instant::now()
        && pending.client_id == client_id
        && pending.redirect_uri == redirect_uri
        && credentials::verifier_matches(verifier, &pending.code_challenge);
    if !redeemable {
        return Err(TokenError::invalid_grant());
    }
    if !server.names_resource(request.resource.as_deref()) {
        return Err(TokenError::invalid_target());
    }
    let client = store::load_client(&server.pool, client_id)
        .await
        .map_err(TokenError::server)?
        .ok_or_else(TokenError::invalid_grant)?;
    let authorization_id = uuid::Uuid::new_v4().to_string();
    let run_id = server
        .bridge
        .open_run(
            &authorization_id,
            &pending.space_id,
            &client.name,
            pending.scope,
        )
        .await
        .map_err(TokenError::server)?;
    let now = crate::foundation::clock::unix_time_millis().map_err(TokenError::server)?;
    let resource = server.resource();
    let new_authorization = NewAuthorization {
        id: &authorization_id,
        client_id,
        space_id: &pending.space_id,
        scope: pending.scope,
        resource: &resource,
        run_id: &run_id,
    };
    store::insert_authorization(&server.pool, &new_authorization, now)
        .await
        .map_err(TokenError::server)?;
    let authorization = Authorization {
        id: authorization_id,
        client_name: client.name,
        space_id: pending.space_id,
        can_write: pending.scope.can_write(),
        resource,
        run_id,
        created_at: now,
        last_used_at: now,
    };
    issue(server, &authorization, now).await
}

async fn refresh(
    server: &ClientAccessServer,
    request: &TokenRequest,
) -> Result<BasicTokenResponse, TokenError> {
    let client_id = required(request.client_id.as_deref(), "client_id")?;
    let refresh_token = required(request.refresh_token.as_deref(), "refresh_token")?;
    let requested = ClientScope::parse(request.scope.as_deref()).ok_or_else(|| {
        TokenError::new(
            BasicErrorResponseType::InvalidScope,
            "Requested scope is not supported",
        )
    })?;
    let now = crate::foundation::clock::unix_time_millis().map_err(TokenError::server)?;
    let authorization = store::take_refresh(
        &server.pool,
        &credentials::digest(refresh_token),
        client_id,
        now,
    )
    .await
    .map_err(TokenError::server)?
    .ok_or_else(TokenError::invalid_grant)?;
    if !server.names_resource(request.resource.as_deref())
        || authorization.resource != server.resource()
    {
        return Err(TokenError::invalid_target());
    }
    if !authorization.scope().allows(requested) {
        return Err(TokenError::new(
            BasicErrorResponseType::InvalidScope,
            "The refresh asks for more than was approved",
        ));
    }
    issue(server, &authorization, now).await
}

/// Every issue creates a fresh Space grant for the access token, so a token never outlives the
/// grant its calls are checked against.
async fn issue(
    server: &ClientAccessServer,
    authorization: &Authorization,
    now: i64,
) -> Result<BasicTokenResponse, TokenError> {
    let grant_id = server
        .bridge
        .issue_grant(authorization)
        .await
        .map_err(TokenError::server)?;
    let access_token = credentials::new_secret().map_err(TokenError::server)?;
    let refresh_token = credentials::new_secret().map_err(TokenError::server)?;
    let access_hash = credentials::digest(&access_token);
    let refresh_hash = credentials::digest(&refresh_token);
    let tokens = IssuedTokens {
        authorization_id: &authorization.id,
        grant_id: &grant_id,
        access_hash: &access_hash,
        access_expires_at: now + millis(ACCESS_TOKEN_LIFETIME),
        refresh_hash: &refresh_hash,
        refresh_expires_at: now + millis(REFRESH_TOKEN_LIFETIME),
    };
    store::insert_tokens(&server.pool, &tokens, now)
        .await
        .map_err(TokenError::server)?;
    let mut response = BasicTokenResponse::new(
        AccessToken::new(access_token),
        BasicTokenType::Bearer,
        EmptyExtraTokenFields {},
    );
    response.set_expires_in(Some(&ACCESS_TOKEN_LIFETIME));
    response.set_refresh_token(Some(RefreshToken::new(refresh_token)));
    response.set_scopes(Some(
        authorization
            .scope()
            .values()
            .into_iter()
            .map(|value| Scope::new(value.to_owned()))
            .collect(),
    ));
    Ok(response)
}

fn required<'a>(value: Option<&'a str>, name: &str) -> Result<&'a str, TokenError> {
    value.filter(|value| !value.is_empty()).ok_or_else(|| {
        TokenError::new(
            BasicErrorResponseType::InvalidRequest,
            &format!("{name} is required"),
        )
    })
}

fn millis(duration: Duration) -> i64 {
    i64::try_from(duration.as_millis()).unwrap_or(i64::MAX)
}
