import type { ConnectorDefinition } from "../../../shared/contracts/generated/extensions/ConnectorDefinition";
import type { PluginInstallation } from "../../../shared/contracts/generated/extensions/PluginInstallation";

/** Resolves the installing plugin for a connector, owning the null case for standalone ones. */
export function ownerPlugin(
  connector: ConnectorDefinition,
  pluginById: ReadonlyMap<string, PluginInstallation>,
) {
  return connector.pluginId === null ? undefined : pluginById.get(connector.pluginId);
}

export function isAppConnector(connector: ConnectorDefinition, plugin: PluginInstallation | undefined) {
  return Boolean(
    plugin?.revision.components.some(
      (component) =>
        component.kind === "app" && component.name === connector.componentName && component.supported,
    ),
  );
}
