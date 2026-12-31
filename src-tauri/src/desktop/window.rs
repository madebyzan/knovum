use crate::foundation::main_window::main_window;
use tauri::{AppHandle, Runtime};

pub fn focus_main<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let window = main_window(app).ok_or_else(|| "main window is unavailable".to_owned())?;
    window.show().map_err(|error| error.to_string())?;
    window.unminimize().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())?;
    Ok(())
}
