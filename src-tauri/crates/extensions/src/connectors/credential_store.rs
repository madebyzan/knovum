use super::accounts;
use rmcp::transport::auth::{AuthError, CredentialStore, StoredCredentials};

use super::super::{
    contracts::{ConnectorAccount, ConnectorAuthorization},
    database, ExtensionRuntime,
};
use std::{collections::BTreeMap, sync::Arc};
pub(super) struct AccountCredentialStore {
    pub runtime: ExtensionRuntime,
    pub connector_id: String,
    pub account_revision: String,
    pub authorization: Option<tokio_util::sync::CancellationToken>,
}

fn require_authority(
    account: &ConnectorAccount,
    revision: &str,
    authorization: Option<&tokio_util::sync::CancellationToken>,
) -> Result<(), AuthError> {
    let authorizing = authorization.is_some_and(|token| !token.is_cancelled());
    if account.revision != revision || account.cleanup_pending || (!account.enabled && !authorizing)
    {
        return Err(AuthError::InternalError("connector-account-revoked".into()));
    }
    Ok(())
}

impl AccountCredentialStore {
    async fn require_authority(&self) -> Result<(), AuthError> {
        let account = super::accounts::load(
            &database::pool(&self.runtime)
                .await
                .map_err(AuthError::InternalError)?,
            &self.connector_id,
        )
        .await
        .map_err(AuthError::InternalError)?;
        require_authority(
            &account,
            &self.account_revision,
            self.authorization.as_ref(),
        )
    }
}

pub(super) async fn lock(
    runtime: &ExtensionRuntime,
    connector_id: &str,
) -> Arc<tokio::sync::Mutex<()>> {
    runtime
        .state()
        .credential_locks
        .lock()
        .await
        .entry(connector_id.into())
        .or_insert_with(|| Arc::new(tokio::sync::Mutex::new(())))
        .clone()
}

pub(crate) async fn remove(runtime: &ExtensionRuntime, connector_id: &str) -> Result<(), String> {
    let lock = lock(runtime, connector_id).await;
    let _guard = lock.lock().await;
    runtime.secrets().remove_secret(&key(connector_id)).await
}

pub(crate) fn key(connector_id: &str) -> String {
    format!("agent-extension:{connector_id}")
}

pub(crate) async fn credentials(
    runtime: &ExtensionRuntime,
    connector_id: &str,
    resource: &str,
) -> Result<BTreeMap<String, String>, String> {
    let lock = super::authorization::account_lock(runtime, connector_id).await;
    let _guard = lock.lock().await;
    let account = accounts::load(&database::pool(runtime).await?, connector_id).await?;
    if !account.enabled || account.cleanup_pending || account.resource != resource {
        return Err("connector-account-revoked-or-resource-changed".into());
    }
    match &account.authorization {
        ConnectorAuthorization::None => Ok(BTreeMap::new()),
        ConnectorAuthorization::Bearer | ConnectorAuthorization::SecretFields { .. } => {
            let document = runtime
                .secrets()
                .read_secret(&key(connector_id))
                .await?
                .ok_or("connector-authorization-required")?;
            serde_json::from_str(&document).map_err(|_| "connector-secret-fields-invalid".into())
        }
        ConnectorAuthorization::OAuth { .. } => {
            Err("oauth-credentials-require-sdk-auth-client".into())
        }
    }
}

#[async_trait::async_trait]
impl CredentialStore for AccountCredentialStore {
    async fn load(&self) -> Result<Option<StoredCredentials>, AuthError> {
        let lock = lock(&self.runtime, &self.connector_id).await;
        let _guard = lock.lock().await;
        self.require_authority().await?;
        let secret = self
            .runtime
            .secrets()
            .read_secret(&key(&self.connector_id))
            .await
            .map_err(AuthError::InternalError)?;
        secret
            .map(|document| {
                serde_json::from_str(&document).map_err(|_| {
                    AuthError::InternalError("stored connector credentials are invalid".into())
                })
            })
            .transpose()
    }
    async fn save(&self, credentials: StoredCredentials) -> Result<(), AuthError> {
        let lock = lock(&self.runtime, &self.connector_id).await;
        let _guard = lock.lock().await;
        self.require_authority().await?;
        let document = serde_json::to_string(&credentials)
            .map_err(|_| AuthError::InternalError("credential serialization failed".into()))?;
        self.runtime
            .secrets()
            .write_secret(&key(&self.connector_id), &document)
            .await
            .map_err(AuthError::InternalError)
    }
    async fn clear(&self) -> Result<(), AuthError> {
        let lock = lock(&self.runtime, &self.connector_id).await;
        let _guard = lock.lock().await;
        self.require_authority().await?;
        self.runtime
            .secrets()
            .remove_secret(&key(&self.connector_id))
            .await
            .map_err(AuthError::InternalError)
    }
}

#[cfg(test)]
#[path = "tests/credentials.rs"]
mod tests;
