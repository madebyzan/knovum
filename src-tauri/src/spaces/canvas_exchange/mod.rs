pub(crate) mod contracts;
mod export;
pub(crate) mod import;
mod mirror;
mod validation;

mod acquisition;
mod content;
mod conversion;
mod file_import;
mod import_control;
pub(crate) mod sample;

use crate::foundation::app_error::AppError;

pub(crate) fn reserve_maintenance(
) -> Result<crate::foundation::job_registry::JobAdmissionReservation, String> {
    import_control::reserve_maintenance()
}

#[tauri::command]
pub(crate) fn cancel_json_canvas_import(mutation_id: String) -> Result<(), AppError> {
    Ok(import_control::cancel(&mutation_id)?)
}

#[tauri::command]
pub(crate) async fn export_json_canvas_file(
    app: tauri::AppHandle,
    request: export::ExportRequest,
) -> Result<(), AppError> {
    Ok(crate::foundation::blocking::run(move || export::write(&app, request)).await?)
}

#[tauri::command]
pub(crate) async fn mirror_space_to_folder(
    app: tauri::AppHandle,
    request: mirror::MirrorRequest,
) -> Result<(), AppError> {
    let knowledge =
        crate::spaces::queries::package_snapshot::collect_knowledge(&app, request.space_id())
            .await?;
    Ok(crate::foundation::blocking::run(move || mirror::write(&app, request, knowledge)).await?)
}

#[tauri::command]
pub(crate) async fn import_json_canvas_file(
    app: tauri::AppHandle,
    request: file_import::ImportRequest,
    on_progress: tauri::ipc::Channel<crate::spaces::assets::import::commit::AssetImportProgress>,
) -> Result<import::JsonCanvasImportReceipt, AppError> {
    file_import::import(app, request, on_progress).await
}

#[cfg(test)]
mod tests;
