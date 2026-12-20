use std::path::PathBuf;

use knovum_foundation_core::app_paths::AppPaths;

mod catalog;
mod coordinator;
mod deno_archive;
mod filesystem;
mod installer;
#[cfg(test)]
mod tests;

pub use coordinator::prepare_media_import_tools_for_job;
pub(crate) use coordinator::prepare_media_import_tools_for_request;

#[derive(Clone)]
pub struct ToolPreparationProgress {
    pub stage: super::preparation_progress::ResourcePreparationStage,
    pub downloaded: u64,
    pub total: Option<u64>,
}

pub struct PreparedMediaImportTools {
    pub yt_dlp: PathBuf,
    pub deno: PathBuf,
}

#[cfg(debug_assertions)]
fn bundled_runtime_dir(_: &dyn AppPaths) -> Result<PathBuf, String> {
    Ok(PathBuf::from(knovum_media_libraries::RUNTIME_DIRECTORY))
}

#[cfg(not(debug_assertions))]
fn bundled_runtime_dir(paths: &dyn AppPaths) -> Result<PathBuf, String> {
    paths
        .resource_dir()
        .map(|directory| directory.join("resources/bundled-runtime"))
}

pub fn resolve_ffmpeg(paths: &dyn AppPaths) -> Result<Option<PathBuf>, String> {
    let directory = bundled_runtime_dir(paths)?;
    #[cfg(debug_assertions)]
    let candidate = directory.join(ffmpeg_name());
    #[cfg(not(debug_assertions))]
    let candidate = directory
        .join(knovum_foundation_core::platform_dir::platform_directory())
        .join(ffmpeg_name());
    Ok(candidate.is_file().then_some(candidate))
}

pub(crate) fn resolve_media_import_tool(
    paths: &dyn AppPaths,
    kind: catalog::MediaImportToolKind,
) -> Result<Option<PathBuf>, String> {
    let Some(descriptor) = catalog::find_descriptor(kind)? else {
        return Ok(None);
    };
    filesystem::verified_installation_path(paths, &descriptor)
}

pub fn resolve_yt_dlp(paths: &dyn AppPaths) -> Result<Option<PathBuf>, String> {
    resolve_media_import_tool(paths, catalog::MediaImportToolKind::YtDlp)
}

pub fn resolve_deno(paths: &dyn AppPaths) -> Result<Option<PathBuf>, String> {
    resolve_media_import_tool(paths, catalog::MediaImportToolKind::Deno)
}

pub const fn ffmpeg_name() -> &'static str {
    executable("bin/ffmpeg", "bin/ffmpeg.exe")
}

pub const fn yt_dlp_name() -> &'static str {
    executable("yt-dlp", "yt-dlp.exe")
}

pub const fn deno_name() -> &'static str {
    executable("deno", "deno.exe")
}

const fn executable(unix: &'static str, windows: &'static str) -> &'static str {
    if cfg!(target_os = "windows") {
        windows
    } else {
        unix
    }
}
