import { useQuery } from "@tanstack/vue-query";
import { computed, onScopeDispose, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { confirmAction } from "../../../foundation/confirm-action/confirm-action";
import { openDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import { useSettingsLeaveContext } from "../../../foundation/lifecycle/use-settings-leave-context";
import type { ConnectorDefinition } from "../../../shared/contracts/generated/extensions/ConnectorDefinition";
import type { PluginConnectorConfiguration } from "../../../shared/contracts/generated/extensions/PluginConnectorConfiguration";
import { pluginQuery } from "../extension-queries";
import { useExtensionChanges } from "../use-extension-changes";
import { configurePluginConnector } from "./connector-operations";

interface DeclaredTransport {
  type: string;
  command?: string;
  args?: string[];
  url?: string;
}
export function usePluginConnectorConfiguration(connector: () => ConnectorDefinition) {
  const { t } = useI18n();
  const plugins = useQuery(pluginQuery);
  const changes = useExtensionChanges();
  const localNetwork = shallowRef(false);
  const baselineNetwork = shallowRef(false);
  const hasConflict = shallowRef(false);
  const dirty = computed(() => localNetwork.value !== baselineNetwork.value);
  const configuration = computed(
    () =>
      plugins.data.value
        ?.find((plugin) => plugin.id === connector().pluginId)
        ?.revision.connectors.find((component) => component.componentName === connector().componentName)
        ?.configuration as DeclaredTransport | undefined,
  );
  function reset() {
    const endpoint = connector().endpoint;
    localNetwork.value = endpoint?.type === "streamable_http" && endpoint.allowLocalNetwork;
    baselineNetwork.value = localNetwork.value;
    hasConflict.value = false;
  }
  watch(
    () => connector().revision,
    () => {
      if (dirty.value) hasConflict.value = true;
      else reset();
    },
    { immediate: true },
  );
  const unregister = useSettingsLeaveContext().register({
    async prepare() {
      if (changes.isPending.value) return false;
      if (!dirty.value) return true;
      return confirmAction({
        title: t("extensions.connectors.discard.title"),
        description: t("extensions.connectors.discard.description"),
        confirmLabel: t("common.discardChanges"),
        danger: true,
      });
    },
    finalize: reset,
  });
  onScopeDispose(unregister);
  function save(selection: PluginConnectorConfiguration) {
    if (changes.isPending.value || hasConflict.value) return;
    const definition = connector();
    void changes.run(async () => {
      const change = await configurePluginConnector(definition, selection);
      const endpoint = change.value.endpoint;
      localNetwork.value = endpoint?.type === "streamable_http" && endpoint.allowLocalNetwork;
      baselineNetwork.value = localNetwork.value;
      return change;
    });
  }
  function chooseExecutable() {
    const definition = connector();
    return changes.run(async () => {
      const path = await openDesktopFileDialog({ directory: false, multiple: false });
      if (typeof path === "string")
        return configurePluginConnector(definition, { type: "stdio", executable: path });
    });
  }
  return { plugins, changes, configuration, localNetwork, hasConflict, save, chooseExecutable };
}
