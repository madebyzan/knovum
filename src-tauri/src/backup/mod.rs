use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_fs::FsExt;

pub(crate) struct MaintenanceShellHook<R: Runtime> {
    pub(crate) set_progress: fn(&AppHandle<R>, Option<u8>) -> Result<(), String>,
    pub(crate) finish_progress: fn(&AppHandle<R>, bool) -> Result<(), String>,
    pub(crate) restart_for_maintenance: fn(&AppHandle<R>) -> !,
}

pub(super) fn report_progress<R: Runtime>(app: &AppHandle<R>, progress: Option<u8>) {
    let Some(hook) = app.try_state::<MaintenanceShellHook<R>>() else {
        return;
    };
    if let Err(error) = (hook.set_progress)(app, progress) {
        log::warn!("failed to set maintenance progress: {error}");
    }
}

use crate::foundation::app_error::{AppError, AppResult};
use crate::foundation::maintenance_gate;

mod admission;
mod archive;
mod archive_format;
pub(crate) mod contracts;
mod database;
mod file_publication;
mod files;
mod journal;
mod journal_validation;
mod maintenance;
mod paths;
mod publish;
mod settings;
mod staging;

#[cfg(test)]
mod tests;

use contracts::{MaintenanceReceipt, PendingOperation};
use paths::AppPaths;

pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("backup")
        .invoke_handler(tauri::generate_handler![
            schedule_backup,
            schedule_restore,
            get_maintenance_receipt,
            acknowledge_maintenance_receipt,
            await_maintenance,
        ])
        .setup(|app, _| {
            maintenance_gate::install(app);
            Ok(())
        })
        .on_event(|app, event| {
            if matches!(event, tauri::RunEvent::Ready) {
                start(app);
            }
        })
        .build()
}

fn start<R: Runtime>(app: &AppHandle<R>) {
    let has_work = maintenance::is_required(app);
    if !maintenance_gate::begin(app, has_work) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if has_work {
            report_progress(&app, Some(5));
        }
        let maintenance = maintenance::run(&app).await;
        let succeeded = matches!(&maintenance, Ok(true));
        if let Err(error) = &maintenance {
            maintenance::show_error(&app, error);
        }
        let outcome = maintenance.map(|_| ());
        maintenance_gate::finish(&app, outcome);
        if has_work {
            if let Some(hook) = app.try_state::<MaintenanceShellHook<R>>() {
                if let Err(error) = (hook.finish_progress)(&app, succeeded) {
                    log::warn!("failed to finish maintenance progress: {error}");
                }
            }
        }
    });
}

#[tauri::command]
async fn await_maintenance<R: Runtime>(app: AppHandle<R>) -> AppResult<()> {
    maintenance_gate::ready(&app).await.map_err(AppError::from)
}

#[tauri::command]
async fn schedule_backup<R: Runtime>(app: AppHandle<R>, destination: String) -> AppResult<()> {
    let path = authorized_path(&app, &destination, false)?;
    if paths::entry_exists(&path)? {
        let metadata = std::fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
        if !metadata.is_file() || metadata.file_type().is_symlink() {
            return Err(AppError::invalid(
                "Backup destination must be a regular file",
            ));
        }
    }
    let _admission = admission::reserve(&app).await?;
    schedule(
        &app,
        PendingOperation::Backup {
            destination: path_string(path)?,
        },
    )
    .map_err(AppError::from)
}

#[tauri::command]
async fn schedule_restore<R: Runtime>(app: AppHandle<R>, source: String) -> AppResult<()> {
    let path = authorized_path(&app, &source, true)?;
    let metadata = std::fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
    if !metadata.is_file() || metadata.file_type().is_symlink() {
        return Err(AppError::invalid("Backup source must be a regular file"));
    }
    let _admission = admission::reserve(&app).await?;
    schedule(
        &app,
        PendingOperation::Restore {
            source: path_string(path)?,
        },
    )
    .map_err(AppError::from)
}

fn schedule<R: Runtime>(app: &AppHandle<R>, operation: PendingOperation) -> Result<(), String> {
    let paths = AppPaths::resolve(app)?;
    if paths::entry_exists(&paths.pending())? {
        return Err("A data maintenance operation is already pending".into());
    }
    if paths::entry_exists(&paths.receipt())? {
        return Err(
            "Dismiss the previous data maintenance receipt before starting another operation"
                .into(),
        );
    }
    let hook = app
        .try_state::<MaintenanceShellHook<R>>()
        .ok_or_else(|| "Maintenance shell restart hook is unavailable".to_owned())?;
    paths::write_pending(&paths, &operation)?;
    (hook.restart_for_maintenance)(app)
}

#[tauri::command]
fn get_maintenance_receipt<R: Runtime>(app: AppHandle<R>) -> AppResult<Option<MaintenanceReceipt>> {
    paths::read_receipt(&AppPaths::resolve(&app)?).map_err(AppError::from)
}

#[tauri::command]
fn acknowledge_maintenance_receipt<R: Runtime>(app: AppHandle<R>) -> AppResult<()> {
    paths::acknowledge_receipt(&AppPaths::resolve(&app)?).map_err(AppError::from)
}

fn authorized_path<R: Runtime>(
    app: &AppHandle<R>,
    path: &str,
    must_exist: bool,
) -> Result<PathBuf, String> {
    let raw = Path::new(path);
    if !app.fs_scope().is_allowed(raw) {
        return Err("Selected path is not authorized".into());
    }
    if must_exist {
        let metadata = std::fs::symlink_metadata(raw).map_err(|error| error.to_string())?;
        if metadata.file_type().is_symlink() {
            return Err("Selected source cannot be a symbolic link".into());
        }
        dunce::canonicalize(raw).map_err(|error| error.to_string())
    } else {
        let parent = raw
            .parent()
            .ok_or("Backup destination has no parent directory")?;
        let parent = dunce::canonicalize(parent).map_err(|error| error.to_string())?;
        Ok(parent.join(
            raw.file_name()
                .ok_or("Backup destination has no filename")?,
        ))
    }
}

fn path_string(path: PathBuf) -> Result<String, String> {
    path.into_os_string()
        .into_string()
        .map_err(|_| "Selected path is not valid UTF-8".into())
}
