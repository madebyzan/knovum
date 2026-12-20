use std::sync::Arc;

/// Minimal secret-store contract so domain crates never depend on `secrets.db` or `tauri`.
#[async_trait::async_trait]
pub trait SecretStore: Send + Sync {
    async fn read_secret(&self, key: &str) -> Result<Option<String>, String>;
    async fn is_secret_configured(&self, key: &str) -> Result<bool, String>;
    async fn write_secret(&self, key: &str, value: &str) -> Result<(), String>;
    async fn remove_secret(&self, key: &str) -> Result<(), String>;
}

#[async_trait::async_trait]
impl<T: SecretStore + ?Sized> SecretStore for &T {
    async fn read_secret(&self, key: &str) -> Result<Option<String>, String> {
        (**self).read_secret(key).await
    }

    async fn is_secret_configured(&self, key: &str) -> Result<bool, String> {
        (**self).is_secret_configured(key).await
    }

    async fn write_secret(&self, key: &str, value: &str) -> Result<(), String> {
        (**self).write_secret(key, value).await
    }

    async fn remove_secret(&self, key: &str) -> Result<(), String> {
        (**self).remove_secret(key).await
    }
}

#[async_trait::async_trait]
impl<T: SecretStore + ?Sized> SecretStore for Arc<T> {
    async fn read_secret(&self, key: &str) -> Result<Option<String>, String> {
        (**self).read_secret(key).await
    }

    async fn is_secret_configured(&self, key: &str) -> Result<bool, String> {
        (**self).is_secret_configured(key).await
    }

    async fn write_secret(&self, key: &str, value: &str) -> Result<(), String> {
        (**self).write_secret(key, value).await
    }

    async fn remove_secret(&self, key: &str) -> Result<(), String> {
        (**self).remove_secret(key).await
    }
}

/// Minimal browser/OS URL opener contract so OAuth flows stay free of `tauri-plugin-opener`.
pub trait ExternalOpener: Send + Sync {
    fn open_url(&self, url: &str) -> Result<(), String>;
}

impl<T: ExternalOpener + ?Sized> ExternalOpener for &T {
    fn open_url(&self, url: &str) -> Result<(), String> {
        (**self).open_url(url)
    }
}

impl<T: ExternalOpener + ?Sized> ExternalOpener for Arc<T> {
    fn open_url(&self, url: &str) -> Result<(), String> {
        (**self).open_url(url)
    }
}

/// Minimal readiness-gate contract for awaiting asynchronous subsystem initialization.
#[async_trait::async_trait]
pub trait ReadinessGate: Send + Sync {
    async fn ready(&self) -> Result<(), String>;
}

#[async_trait::async_trait]
impl<T: ReadinessGate + ?Sized> ReadinessGate for &T {
    async fn ready(&self) -> Result<(), String> {
        (**self).ready().await
    }
}

#[async_trait::async_trait]
impl<T: ReadinessGate + ?Sized> ReadinessGate for Arc<T> {
    async fn ready(&self) -> Result<(), String> {
        (**self).ready().await
    }
}

/// Minimal maintenance-gate contract so domain crates await backup/restore quiescence without `tauri`.
#[async_trait::async_trait]
pub trait MaintenanceGate: Send + Sync {
    async fn ready(&self) -> Result<(), String>;
}

#[async_trait::async_trait]
impl<T: MaintenanceGate + ?Sized> MaintenanceGate for &T {
    async fn ready(&self) -> Result<(), String> {
        (**self).ready().await
    }
}

#[async_trait::async_trait]
impl<T: MaintenanceGate + ?Sized> MaintenanceGate for Arc<T> {
    async fn ready(&self) -> Result<(), String> {
        (**self).ready().await
    }
}
