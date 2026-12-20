use super::super::{
    content::{self, PackageFiles},
    contracts::{
        MarketplaceSource, PluginManifest, PluginMarketplace, PluginPublication, PluginRelease,
        PluginSource,
    },
};
use crate::ExtensionRuntime;
use knovum_foundation_core::app_error::AppResult;
use tokio_util::sync::CancellationToken;

pub(super) const MARKETPLACE_ID: &str = "knovum-bundled";

pub(crate) struct BundledPlugin {
    pub id: &'static str,
    pub name: &'static str,
    pub manifest: &'static str,
}

pub(crate) const PACKAGES: &[BundledPlugin] = &[BundledPlugin {
    id: "b39bd049-006d-4ec6-a16c-548f8086e837",
    name: "evidence-research",
    manifest: include_str!("../../../../resources/agent-plugins/evidence-research/plugin.json"),
}];

pub(crate) fn require(name: &str) -> Result<&'static BundledPlugin, String> {
    PACKAGES
        .iter()
        .find(|package| package.name == name)
        .ok_or_else(|| "bundled-plugin-not-found".into())
}

pub(crate) fn marketplace() -> PluginMarketplace {
    PluginMarketplace {
        id: MARKETPLACE_ID.into(),
        name: "knovum".into(),
        display_name: "Knovum".into(),
        source: MarketplaceSource::Bundled,
        releases: PACKAGES
            .iter()
            .map(|package| PluginRelease {
                publisher_id: "knovum".into(),
                name: package.name.into(),
                description: serde_json::from_str::<PluginManifest>(package.manifest)
                    .expect("bundled manifest is repository-owned and validated")
                    .description
                    .unwrap_or_default(),
                source: PluginSource::Bundled {
                    name: package.name.into(),
                },
            })
            .collect(),
    }
}

pub(crate) fn require_publication(
    publication: &PluginPublication,
    source: &PluginSource,
) -> Result<(), String> {
    let package = require(&publication.plugin_name)?;
    if publication.publisher_id != "knovum"
        || !matches!(source, PluginSource::Bundled { name } if name == package.name)
    {
        return Err("bundled-publication-source-mismatch".into());
    }
    Ok(())
}

pub(crate) async fn read(
    runtime: &ExtensionRuntime,
    name: &str,
    cancellation: &CancellationToken,
) -> AppResult<(PackageFiles, String)> {
    let package = require(name)?;
    #[cfg(debug_assertions)]
    let directory = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../resources/agent-plugins")
        .join(package.name);
    #[cfg(not(debug_assertions))]
    let directory = runtime
        .paths()
        .resource_dir()?
        .join("resources/agent-plugins")
        .join(package.name);
    #[cfg(debug_assertions)]
    let _ = runtime;
    let cancellation = cancellation.clone();
    let files = knovum_foundation_core::blocking::run(move || {
        content::directory_files(&directory, &cancellation)
    })
    .await?;
    let revision = content::files_digest(&files);
    Ok((files, revision))
}

#[cfg(test)]
#[path = "tests/bundled.rs"]
mod tests;
