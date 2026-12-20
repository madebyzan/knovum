mod archive;
mod git;
mod git_http;
mod network;
use super::super::{
    content::{self, PackageFiles},
    contracts::PluginSource,
};
pub(super) use archive::read_bounded;
use knovum_foundation_core::app_error::AppResult;
use std::path::Path;
use tokio_util::sync::CancellationToken;

pub(crate) async fn read(
    app: &crate::ExtensionRuntime,
    source: &PluginSource,
    cancellation: &CancellationToken,
) -> AppResult<(PackageFiles, String)> {
    match source {
        PluginSource::Bundled { name } => super::bundled::read(app, name, cancellation).await,
        PluginSource::Directory { path } => {
            let path = path.clone();
            let cancellation = cancellation.clone();
            let files = knovum_foundation_core::blocking::run(move || {
                directory_files(Path::new(&path), &cancellation)
            })
            .await?;
            let revision = content::files_digest(&files);
            Ok((files, revision))
        }
        PluginSource::Zip { path } => {
            let path = path.clone();
            let cancellation = cancellation.clone();
            knovum_foundation_core::blocking::run(move || {
                archive::read_file(Path::new(&path), &cancellation)
            })
            .await
        }
        PluginSource::HttpsZip { url, sha256 } => {
            let bytes = network::download(url, 64 * 1024 * 1024).await?;
            let digest = content::digest(&bytes);
            if sha256.as_ref().is_some_and(|expected| expected != &digest) {
                return Err("package-download-digest-mismatch".into());
            }
            let cancellation = cancellation.clone();
            let files = knovum_foundation_core::blocking::run(move || {
                archive::extract(bytes, &cancellation)
            })
            .await?;
            Ok((files, digest))
        }
        PluginSource::Git {
            url,
            reference,
            subdirectory,
        } => {
            let (parsed, addresses) = network::resolve_url(url).await?;
            let (url, reference, subdirectory) =
                (parsed.to_string(), reference.clone(), subdirectory.clone());
            let cancellation = cancellation.clone();
            knovum_foundation_core::blocking::run(move || {
                git::read(&url, &reference, &subdirectory, addresses, cancellation)
            })
            .await
        }
    }
}

pub(crate) use super::super::content::directory_files;

pub(crate) async fn download(url: &str, limit: usize) -> Result<Vec<u8>, String> {
    network::download(url, limit).await
}

#[cfg(test)]
mod tests;
