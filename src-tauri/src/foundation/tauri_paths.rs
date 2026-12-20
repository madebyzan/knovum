use std::{path::PathBuf, sync::Arc};

use knovum_foundation_core::{
    app_paths::AppPaths,
    host_services::{ExternalOpener, MaintenanceGate},
    settings_store::SettingsStore,
};
use tauri::{AppHandle, Manager, Runtime, Wry};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_store::StoreExt;

pub(crate) struct TauriAppPaths<'a, R: Runtime = Wry>(pub(crate) &'a AppHandle<R>);

impl<R: Runtime> AppPaths for TauriAppPaths<'_, R> {
    fn app_data_dir(&self) -> Result<PathBuf, String> {
        self.0
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())
    }

    fn app_config_dir(&self) -> Result<PathBuf, String> {
        self.0
            .path()
            .app_config_dir()
            .map_err(|error| error.to_string())
    }

    fn app_cache_dir(&self) -> Result<PathBuf, String> {
        self.0
            .path()
            .app_cache_dir()
            .map_err(|error| error.to_string())
    }

    fn resource_dir(&self) -> Result<PathBuf, String> {
        self.0
            .path()
            .resource_dir()
            .map_err(|error| error.to_string())
    }
}

pub(crate) struct OwnedTauriAppPaths<R: Runtime = Wry>(pub(crate) AppHandle<R>);

impl<R: Runtime> OwnedTauriAppPaths<R> {
    pub(crate) fn shared(app: &AppHandle<R>) -> Arc<dyn AppPaths> {
        Arc::new(Self(app.clone()))
    }
}

impl<R: Runtime> AppPaths for OwnedTauriAppPaths<R> {
    fn app_data_dir(&self) -> Result<PathBuf, String> {
        self.0
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())
    }

    fn app_config_dir(&self) -> Result<PathBuf, String> {
        self.0
            .path()
            .app_config_dir()
            .map_err(|error| error.to_string())
    }

    fn app_cache_dir(&self) -> Result<PathBuf, String> {
        self.0
            .path()
            .app_cache_dir()
            .map_err(|error| error.to_string())
    }

    fn resource_dir(&self) -> Result<PathBuf, String> {
        self.0
            .path()
            .resource_dir()
            .map_err(|error| error.to_string())
    }
}

pub(crate) struct TauriSettingsStore<'a, R: Runtime = Wry> {
    app: &'a AppHandle<R>,
    store_name: &'static str,
}

impl<'a, R: Runtime> TauriSettingsStore<'a, R> {
    pub(crate) fn settings(app: &'a AppHandle<R>) -> Self {
        Self {
            app,
            store_name: "settings.json",
        }
    }
}

impl<R: Runtime> SettingsStore for TauriSettingsStore<'_, R> {
    fn get_json(&self, key: &str) -> Result<Option<serde_json::Value>, String> {
        let store = self
            .app
            .store(self.store_name)
            .map_err(|error| error.to_string())?;
        Ok(store.get(key))
    }

    fn set_json(&self, key: &str, value: serde_json::Value) -> Result<(), String> {
        let store = self
            .app
            .store(self.store_name)
            .map_err(|error| error.to_string())?;
        store.set(key, value);
        store.save().map_err(|error| error.to_string())
    }
}

pub(crate) struct OwnedTauriSettingsStore<R: Runtime = Wry> {
    app: AppHandle<R>,
    store_name: &'static str,
}

impl<R: Runtime> OwnedTauriSettingsStore<R> {
    pub(crate) fn settings(app: &AppHandle<R>) -> Arc<dyn SettingsStore> {
        Arc::new(Self {
            app: app.clone(),
            store_name: "settings.json",
        })
    }
}

impl<R: Runtime> SettingsStore for OwnedTauriSettingsStore<R> {
    fn get_json(&self, key: &str) -> Result<Option<serde_json::Value>, String> {
        TauriSettingsStore {
            app: &self.app,
            store_name: self.store_name,
        }
        .get_json(key)
    }

    fn set_json(&self, key: &str, value: serde_json::Value) -> Result<(), String> {
        TauriSettingsStore {
            app: &self.app,
            store_name: self.store_name,
        }
        .set_json(key, value)
    }
}

pub(crate) struct OwnedTauriOpener<R: Runtime = Wry>(pub(crate) AppHandle<R>);

impl<R: Runtime> OwnedTauriOpener<R> {
    pub(crate) fn shared(app: &AppHandle<R>) -> Arc<dyn ExternalOpener> {
        Arc::new(Self(app.clone()))
    }
}

impl<R: Runtime> ExternalOpener for OwnedTauriOpener<R> {
    fn open_url(&self, url: &str) -> Result<(), String> {
        self.0
            .opener()
            .open_url(url, None::<&str>)
            .map_err(|error| error.to_string())
    }
}

pub(crate) struct TauriMaintenanceGate<'a, R: Runtime = Wry>(pub(crate) &'a AppHandle<R>);

#[async_trait::async_trait]
impl<R: Runtime> MaintenanceGate for TauriMaintenanceGate<'_, R> {
    async fn ready(&self) -> Result<(), String> {
        crate::foundation::maintenance_gate::ready(self.0).await
    }
}

pub(crate) struct OwnedTauriMaintenanceGate<R: Runtime = Wry>(pub(crate) AppHandle<R>);

impl<R: Runtime> OwnedTauriMaintenanceGate<R> {
    pub(crate) fn shared(app: &AppHandle<R>) -> Arc<dyn MaintenanceGate> {
        Arc::new(Self(app.clone()))
    }
}

#[async_trait::async_trait]
impl<R: Runtime> MaintenanceGate for OwnedTauriMaintenanceGate<R> {
    async fn ready(&self) -> Result<(), String> {
        crate::foundation::maintenance_gate::ready(&self.0).await
    }
}
