use super::super::{
    content::{self, PackageFiles},
    contracts::{ExtensionChange, PluginInstallation, PluginPublication, PluginSource},
    database,
    plugin_packages::ReviewedPackage,
    plugins,
};
use crate::ExtensionRuntime;

pub(super) async fn commit(
    app: &ExtensionRuntime,
    plugin_id: &str,
    source: PluginSource,
    reviewed: ReviewedPackage,
    files: PackageFiles,
    builtin: bool,
    publication: Option<PluginPublication>,
) -> Result<ExtensionChange<PluginInstallation>, String> {
    reviewed.require_installable()?;
    let pool = database::pool(app).await?;
    let previous = plugins::list(&pool)
        .await?
        .into_iter()
        .find(|plugin| plugin.id == plugin_id);
    let enabled = previous
        .as_ref()
        .map(|plugin| plugin.enabled)
        .unwrap_or(true);
    let installation = PluginInstallation {
        id: plugin_id.into(),
        source,
        revision: reviewed.inspection,
        enabled,
        builtin,
        publication,
    };
    let directory = content::root(app)?
        .join("plugins")
        .join(plugin_id)
        .join("revisions")
        .join(&installation.revision.digest);
    knovum_foundation::blocking::run(move || content::publish(&directory, &files)).await?;
    let components = super::connectors::resolve(
        app,
        &installation,
        previous.as_ref(),
        &super::super::connectors::definitions::list(&pool).await?,
    )?;
    let previous_skills = super::super::skills::list(&pool).await?;
    let mut tx = knovum_sqlite::begin_write(&pool)
        .await
        .map_err(|error| error.to_string())?;
    sqlx::query("INSERT INTO plugins(id,document) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET document=excluded.document")
        .bind(plugin_id).bind(sqlx::types::Json(&installation)).execute(&mut *tx).await.map_err(|error| error.to_string())?;
    sqlx::query("DELETE FROM skills WHERE json_extract(document,'$.pluginId')=$1")
        .bind(plugin_id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    for mut skill in reviewed.skills {
        if let Some(previous) = previous_skills.iter().find(|previous| {
            previous.plugin_id.as_deref() == Some(plugin_id) && previous.name == skill.name
        }) {
            skill.id = previous.id.clone();
        }
        skill.plugin_id = Some(plugin_id.into());
        sqlx::query("INSERT INTO skills(id,document) VALUES($1,$2)")
            .bind(&skill.id)
            .bind(sqlx::types::Json(&skill))
            .execute(&mut *tx)
            .await
            .map_err(|error| error.to_string())?;
    }
    super::connectors::publish_on(
        &mut tx,
        &installation.id,
        &installation.revision.digest,
        &components,
    )
    .await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    super::super::mcp::sessions::revoke_plugin(app, plugin_id).await;
    Ok(ExtensionChange::committed(
        installation,
        [
            super::super::connector_lifecycle::cleanup::collect(app).await,
            super::super::reclamation::collect(app).await,
        ],
    ))
}

pub(super) async fn remove_installed(
    app: &ExtensionRuntime,
    plugin_id: &str,
) -> Result<ExtensionChange<()>, String> {
    let pool = database::pool(app).await?;
    plugins::load(&pool, plugin_id).await?;
    let mut tx = knovum_sqlite::begin_write(&pool)
        .await
        .map_err(|error| error.to_string())?;
    sqlx::query("DELETE FROM plugins WHERE id=$1")
        .bind(plugin_id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    sqlx::query("DELETE FROM skills WHERE json_extract(document,'$.pluginId')=$1")
        .bind(plugin_id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    sqlx::query("DELETE FROM connections WHERE json_extract(document,'$.connectorId') IN (SELECT id FROM connectors WHERE json_extract(document,'$.pluginId')=$1)")
        .bind(plugin_id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    sqlx::query("DELETE FROM connectors WHERE json_extract(document,'$.pluginId')=$1")
        .bind(plugin_id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    tx.commit().await.map_err(|error| error.to_string())?;
    super::super::mcp::sessions::revoke_plugin(app, plugin_id).await;
    Ok(ExtensionChange::committed(
        (),
        [
            super::super::connector_lifecycle::cleanup::collect(app).await,
            super::super::reclamation::collect(app).await,
        ],
    ))
}
