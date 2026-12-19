import { useQuery, useMutation } from "@tanstack/vue-query";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { confirmAction } from "../../../foundation/confirm-action/confirm-action";
import { usePluginLabels } from "../../../foundation/extensions/plugin-labels";
import type { PluginInspection } from "../../../shared/contracts/generated/extensions/PluginInspection";
import type { PluginInstallation } from "../../../shared/contracts/generated/extensions/PluginInstallation";
import type { PluginPublication } from "../../../shared/contracts/generated/extensions/PluginPublication";
import type { PluginSource } from "../../../shared/contracts/generated/extensions/PluginSource";
import type { StrictOmit } from "../../../shared/contracts/strict-omit";
import { pluginQuery } from "../extension-queries";
import { useExtensionChanges } from "../use-extension-changes";
import {
  inspectPluginSource,
  inspectPluginUpdate,
  installPlugin,
  updatePlugin,
  uninstallPlugin,
} from "./plugin-operations";

export interface PluginInstallationProposal {
  source: PluginSource;
  inspection: PluginInspection;
  previous?: PluginInstallation;
  publication: PluginPublication | null;
}

type PluginInspectionRequest = StrictOmit<PluginInstallationProposal, "inspection">;

export function usePluginInstallations() {
  const { t } = useI18n();
  const plugins = useQuery(pluginQuery);
  const { describePlugin } = usePluginLabels();
  const changes = useExtensionChanges();
  const review = shallowRef<PluginInstallationProposal>();
  const inspection = useMutation({
    mutationFn: async ({ source, previous, publication }: PluginInspectionRequest) => {
      const inspected = previous
        ? await inspectPluginUpdate(previous.id)
        : { source, inspection: await inspectPluginSource(source) };
      review.value = { ...inspected, ...(previous ? { previous } : {}), publication };
    },
  });
  async function inspect(
    source: PluginSource,
    previous?: PluginInstallation,
    publication: PluginPublication | null = null,
  ) {
    return inspection
      .mutateAsync({ source, ...(previous ? { previous } : {}), publication })
      .then(() => true)
      .catch(() => false);
  }
  function inspectRelease(source: PluginSource, publication: PluginPublication) {
    return inspect(source, undefined, publication);
  }
  async function commit() {
    const reviewed = review.value;
    if (!reviewed) return false;
    const committed = await changes.run(() =>
      reviewed.previous
        ? updatePlugin(reviewed.previous.id, reviewed.inspection.digest)
        : installPlugin(reviewed.source, reviewed.inspection.digest, reviewed.publication),
    );
    if (committed) review.value = undefined;
    return committed;
  }
  async function uninstall(plugin: PluginInstallation) {
    const label = describePlugin(plugin.source, plugin.revision.manifest.name);
    const isConfirmed = await confirmAction({
      title: t("extensions.plugins.uninstall.title", { name: label.name }),
      description: t("extensions.plugins.uninstall.description"),
      confirmLabel: t("extensions.plugins.uninstall.action"),
      danger: true,
    });
    if (!isConfirmed) return false;
    return changes.run(() => uninstallPlugin(plugin.id));
  }
  const isBusy = computed(() => changes.isPending.value || inspection.isPending.value);

  return {
    plugins,
    changes,
    inspection,
    review,
    isBusy,
    inspect,
    inspectRelease,
    commit,
    uninstall,
  };
}
