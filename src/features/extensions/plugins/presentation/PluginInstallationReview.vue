<script setup lang="ts">
import { Blocks, ShieldCheck } from "@lucide/vue";
import { computed } from "vue";

import { usePluginLabels } from "../../../../foundation/extensions/plugin-labels";
import type { PluginInspection } from "../../../../shared/contracts/generated/extensions/PluginInspection";
import type { PluginSource } from "../../../../shared/contracts/generated/extensions/PluginSource";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
const props = defineProps<{
  source: PluginSource;
  inspection: PluginInspection;
  busy: boolean;
  isUpdate: boolean;
}>();
const { describePlugin, describePluginComponent } = usePluginLabels();
const pluginLabel = computed(() =>
  describePlugin(props.source, props.inspection.manifest.name, props.inspection.manifest.description),
);
const componentRows = computed(() =>
  props.inspection.components.map((component) => ({
    key: `${component.kind}:${component.name}`,
    presentation: describePluginComponent(props.source, props.inspection.manifest.name, component),
  })),
);
const canInstall = computed(() => {
  const operationalComponents = props.inspection.components.filter((component) =>
    ["skill", "mcp", "connector"].includes(component.kind),
  );
  return (
    operationalComponents.length > 0 && props.inspection.components.every((component) => component.supported)
  );
});
const emit = defineEmits<{ commit: []; cancel: [] }>();
</script>

<template>
  <section data-testid="plugin-installation-review" class="space-y-5">
    <div class="flex items-start gap-3">
      <div
        class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-fg-secondary"
      >
        <Blocks class="size-5" :stroke-width="1.5" />
      </div>
      <div class="min-w-0">
        <h3 class="text-title-sm font-semibold break-words">
          {{ pluginLabel.name }}
          <span v-if="inspection.manifest.version" class="text-body font-normal text-fg-tertiary">{{
            inspection.manifest.version
          }}</span>
        </h3>
        <p v-if="pluginLabel.description" class="mt-1 text-body text-fg-secondary">
          {{ pluginLabel.description }}
        </p>
      </div>
    </div>
    <p class="flex items-start gap-2 rounded-lg bg-surface-muted p-3 text-caption text-fg-secondary">
      <ShieldCheck class="mt-0.5 size-4 shrink-0" :stroke-width="1.5" />{{
        $t("extensions.plugins.installation.authorizationHint")
      }}
    </p>
    <section class="space-y-2">
      <h3 class="text-body font-medium">{{ $t("extensions.plugins.capabilities") }}</h3>
      <ul class="divide-y divide-stroke-divider rounded-lg bg-surface-muted px-3">
        <li v-for="{ key, presentation } in componentRows" :key="key" class="space-y-1 py-2.5 text-body">
          <div class="flex flex-wrap items-center gap-2">
            <UiBadge size="sm">{{ presentation.kindLabel }}</UiBadge>
            <span class="min-w-0 font-medium break-words text-fg-primary">{{ presentation.name }}</span>
          </div>
          <p v-if="presentation.description" class="text-caption leading-relaxed text-fg-secondary">
            {{ presentation.description }}
          </p>
          <p v-if="presentation.diagnostic" class="text-caption text-fg-warning">
            {{ presentation.diagnostic }}
          </p>
        </li>
      </ul>
    </section>
    <details class="text-caption text-fg-secondary">
      <summary
        class="w-fit rounded-sm py-1 outline-none focus-visible:outline-2 focus-visible:outline-stroke-focus"
      >
        {{ $t("extensions.plugins.verification.title") }}
      </summary>
      <p class="mt-2 rounded-md bg-surface-muted p-3 font-mono break-all">SHA-256: {{ inspection.digest }}</p>
    </details>
    <section
      v-for="connector in inspection.connectors"
      :key="connector.componentName"
      class="space-y-2 rounded-lg bg-surface-muted p-3 text-caption"
    >
      <h3 class="font-medium">{{ connector.name }}</h3>
      <p v-if="connector.description" class="text-fg-secondary">{{ connector.description }}</p>
      <pre class="max-h-40 overflow-auto whitespace-pre-wrap">{{
        JSON.stringify(
          { configuration: connector.configuration, authorization: connector.authorization },
          null,
          2,
        )
      }}</pre>
    </section>
    <p v-if="!canInstall" role="alert" class="text-caption text-fg-warning">
      {{ $t("extensions.plugins.installation.incomplete") }}
    </p>
    <div class="flex justify-end gap-2 border-t border-stroke-divider pt-4">
      <UiButton
        variant="primary"
        :disabled="busy || !canInstall"
        data-testid="confirm-plugin-installation"
        @click="emit('commit')"
        ><UiSpinner v-if="busy" class="size-3.5" />{{
          $t(isUpdate ? "extensions.plugins.update.action" : "extensions.plugins.installation.install")
        }}</UiButton
      >
      <UiButton :disabled="busy" variant="ghost" @click="emit('cancel')">{{ $t("common.cancel") }}</UiButton>
    </div>
  </section>
</template>
