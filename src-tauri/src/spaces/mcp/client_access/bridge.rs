use axum::{body::Body, http::Request, response::Response};

use super::{
    contracts::{McpClientConsent, McpConsentSpace},
    scope::ClientScope,
    store::{AccessBinding, Authorization},
};

#[async_trait::async_trait]
pub(super) trait SpaceBridge: Send + Sync {
    fn announce_consent(&self, consent: &McpClientConsent);
    fn withdraw_consent(&self, consent_id: &str);
    async fn consent_spaces(&self) -> Result<Vec<McpConsentSpace>, String>;
    async fn open_run(
        &self,
        authorization_id: &str,
        space_id: &str,
        client_name: &str,
        scope: ClientScope,
    ) -> Result<String, String>;
    async fn is_run_open(&self, run_id: &str) -> Result<bool, String>;
    async fn issue_grant(&self, authorization: &Authorization) -> Result<String, String>;
    async fn serve(&self, binding: &AccessBinding, request: Request<Body>) -> Response;
    async fn close(&self, authorization: &Authorization) -> Result<(), String>;
}
