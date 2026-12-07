<script setup lang="ts">
import { Package } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { usePluginLabels } from "../../../../foundation/extensions/plugin-labels";
import type { PluginInstallation } from "../../../../shared/contracts/generated/extensions/PluginInstallation";
import ExtensionIdentity from "../../presentation/ExtensionIdentity.vue";
import PluginActions from "./PluginActions.vue";
const props = defineProps<{ plugin: PluginInstallation; busy: boolean }>();
defineEmits<{ inspect: []; toggle: []; update: []; uninstall: [] }>();
const { t } = useI18n();
const { describePlugin, formatCapabilitySummary } = usePluginLabels();
const label = computed(() =>
  describePlugin(
    props.plugin.source,
    props.plugin.revision.manifest.name,
    props.plugin.revision.manifest.description,
  ),
);
const statusText = computed(() => {
  const parts: string[] = [];
  if (props.plugin.builtin) parts.push(t("extensions.plugins.bundled"));
  const summary = formatCapabilitySummary(props.plugin.revision.components);
  if (summary) parts.push(summary);
  return parts.join(" · ");
});
</script>
<template>
  <ExtensionIdentity
    :name="label.name"
    :description="label.description"
    :icon="Package"
    :muted="!plugin.enabled"
    :data-testid="`plugin-${plugin.id}`"
    @inspect="$emit('inspect')"
  >
    <template #status
      ><span v-if="statusText" class="mt-1 block text-caption text-fg-tertiary">{{
        statusText
      }}</span></template
    >
    <PluginActions
      :plugin="plugin"
      :busy="busy"
      @toggle="$emit('toggle')"
      @update="$emit('update')"
      @uninstall="$emit('uninstall')"
    />
  </ExtensionIdentity>
</template>
