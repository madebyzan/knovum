use super::super::{
    contracts::PluginSource,
    database, plugin_packages,
    plugins::{bundled, list},
    ExtensionState,
};
use super::installation;
use tauri::{AppHandle, Manager};

pub(crate) async fn reconcile_bundled_plugins(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    for plugin in list(&database::pool(app).await?)
        .await?
        .into_iter()
        .filter(|plugin| plugin.builtin)
    {
        let Some(package) = bundled::PACKAGES
            .iter()
            .find(|package| package.id == plugin.id)
        else {
            let change = installation::remove_installed(app, &plugin.id).await?;
            if !change.cleanup_errors.is_empty() {
                return Err(change.cleanup_errors.join("\n"));
            }
            continue;
        };
        let (files, revision) = bundled::read(app, package.name, &state.shutdown)
            .await
            .map_err(|error| error.message)?;
        if plugin.revision.digest == revision && plugin.revision.manifest.name == package.name {
            continue;
        }
        let publication = plugin.publication.map(|mut publication| {
            publication.plugin_name = package.name.into();
            publication
        });
        let reviewed = plugin_packages::inspect(&files, revision)?;
        let change = installation::commit(
            app,
            package.id,
            PluginSource::Bundled {
                name: package.name.into(),
            },
            reviewed,
            files,
            true,
            publication,
        )
        .await?;
        if !change.cleanup_errors.is_empty() {
            return Err(change.cleanup_errors.join("\n"));
        }
    }
    Ok(())
}
