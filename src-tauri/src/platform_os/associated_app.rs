use std::path::Path;

/// Opens an authorized file in the application the system associates with it — Photos for a
/// picture on Windows, Preview on macOS — exactly as double-clicking it in the file manager would.
pub(crate) fn open(app: &tauri::AppHandle, file: &Path) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;

    app.opener()
        .open_path(file.to_string_lossy().into_owned(), None::<String>)
        .map_err(|error| error.to_string())
}

/// Reveals a file or directory in the system file manager (Finder on macOS, Explorer on Windows)
/// with the item highlighted so users can inspect or drag it directly.
pub(crate) fn reveal(app: &tauri::AppHandle, path: &Path) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;

    app.opener()
        .reveal_item_in_dir(path)
        .map_err(|error| error.to_string())
}
