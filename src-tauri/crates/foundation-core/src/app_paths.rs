use std::{path::PathBuf, sync::Arc};

/// Minimal host-path contract so leaf domain crates stay free of `tauri::AppHandle`.
pub trait AppPaths: Send + Sync {
    fn app_data_dir(&self) -> Result<PathBuf, String>;
    fn app_config_dir(&self) -> Result<PathBuf, String>;
    fn app_cache_dir(&self) -> Result<PathBuf, String>;
    fn resource_dir(&self) -> Result<PathBuf, String>;
}

impl<T: AppPaths + ?Sized> AppPaths for &T {
    fn app_data_dir(&self) -> Result<PathBuf, String> {
        (**self).app_data_dir()
    }

    fn app_config_dir(&self) -> Result<PathBuf, String> {
        (**self).app_config_dir()
    }

    fn app_cache_dir(&self) -> Result<PathBuf, String> {
        (**self).app_cache_dir()
    }

    fn resource_dir(&self) -> Result<PathBuf, String> {
        (**self).resource_dir()
    }
}

impl<T: AppPaths + ?Sized> AppPaths for Arc<T> {
    fn app_data_dir(&self) -> Result<PathBuf, String> {
        (**self).app_data_dir()
    }

    fn app_config_dir(&self) -> Result<PathBuf, String> {
        (**self).app_config_dir()
    }

    fn app_cache_dir(&self) -> Result<PathBuf, String> {
        (**self).app_cache_dir()
    }

    fn resource_dir(&self) -> Result<PathBuf, String> {
        (**self).resource_dir()
    }
}
