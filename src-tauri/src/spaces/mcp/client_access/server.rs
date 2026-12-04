use std::{
    collections::HashMap,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
};

use axum::{
    body::Body,
    extract::State,
    http::{Request, StatusCode},
    middleware::{self, Next},
    response::Response,
    routing::{any, get, post},
    Router,
};
use sqlx::SqlitePool;
use tokio::time::Instant;

use super::{
    super::transport::{bound_body, require_local_request, MCP_HOST, MCP_PATH},
    authorize,
    bridge::SpaceBridge,
    consent::Consents,
    metadata, registration, resource,
    scope::ClientScope,
    store, token,
};

const PROTECTED_RESOURCE_METADATA_PATH: &str = "/.well-known/oauth-protected-resource";

pub(super) struct PendingCode {
    pub(super) client_id: String,
    pub(super) redirect_uri: String,
    pub(super) code_challenge: String,
    pub(super) space_id: String,
    pub(super) scope: ClientScope,
    pub(super) expires_at: Instant,
}

/// Issuer and resource include the port, so tokens issued on another port are refused.
pub(super) struct ClientAccessServer {
    origin: String,
    pub(super) pool: SqlitePool,
    pub(super) bridge: Arc<dyn SpaceBridge>,
    pub(super) consents: Consents,
    codes: Mutex<HashMap<String, PendingCode>>,
}

impl ClientAccessServer {
    pub(super) fn new(port: u16, pool: SqlitePool, bridge: Arc<dyn SpaceBridge>) -> Arc<Self> {
        Arc::new(Self {
            origin: format!("http://{MCP_HOST}:{port}"),
            pool,
            bridge,
            consents: Consents::default(),
            codes: Mutex::default(),
        })
    }

    pub(super) fn issuer(&self) -> &str {
        &self.origin
    }

    pub(super) fn resource(&self) -> String {
        format!("{}{MCP_PATH}", self.origin)
    }

    pub(super) fn endpoint(&self, path: &str) -> String {
        format!("{}{path}", self.origin)
    }

    pub(super) fn protected_resource_metadata(&self) -> String {
        format!(
            "{}{PROTECTED_RESOURCE_METADATA_PATH}{MCP_PATH}",
            self.origin
        )
    }

    /// RFC 8707: an absent `resource` means this server; a present one must name it.
    pub(super) fn names_resource(&self, requested: Option<&str>) -> bool {
        requested.is_none_or(|value| value.trim_end_matches('/') == self.resource())
    }

    pub(super) fn host(&self) -> &str {
        self.origin.trim_start_matches("http://")
    }

    pub(super) fn store_code(&self, code_hash: String, code: PendingCode) {
        let mut codes = self.codes();
        let now = Instant::now();
        codes.retain(|_, pending| pending.expires_at > now);
        codes.insert(code_hash, code);
    }

    pub(super) fn take_code(&self, code_hash: &str) -> Option<PendingCode> {
        self.codes().remove(code_hash)
    }

    fn codes(&self) -> MutexGuard<'_, HashMap<String, PendingCode>> {
        self.codes.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) async fn revoke(&self, authorization_id: &str) -> Result<(), String> {
        revoke(&self.pool, self.bridge.as_ref(), authorization_id).await
    }

    pub(super) fn router(self: &Arc<Self>) -> Router {
        let resource_metadata = format!("{PROTECTED_RESOURCE_METADATA_PATH}{MCP_PATH}");
        Router::new()
            .route(
                PROTECTED_RESOURCE_METADATA_PATH,
                get(metadata::protected_resource),
            )
            .route(&resource_metadata, get(metadata::protected_resource))
            .route(
                "/.well-known/oauth-authorization-server",
                get(metadata::authorization_server),
            )
            .route("/register", post(registration::register))
            .route("/authorize", get(authorize::start))
            .route("/authorize/wait/{consent_id}", get(authorize::wait))
            .route("/token", post(token::exchange))
            .route(MCP_PATH, any(resource::serve))
            .layer(middleware::from_fn_with_state(self.clone(), guard))
            .with_state(self.clone())
    }
}

/// Deleting the authorization deletes its tokens first, so no request is admitted while the Run
/// and grants it used are being closed.
pub(super) async fn revoke(
    pool: &SqlitePool,
    bridge: &dyn SpaceBridge,
    authorization_id: &str,
) -> Result<(), String> {
    match store::delete_authorization(pool, authorization_id).await? {
        Some(authorization) => bridge.close(&authorization).await,
        None => Ok(()),
    }
}

async fn guard(
    State(server): State<Arc<ClientAccessServer>>,
    request: Request<Body>,
    next: Next,
) -> Result<Response, StatusCode> {
    require_local_request(request.headers(), server.host())?;
    let bounded = bound_body(request).await?;
    Ok(next.run(bounded).await)
}
