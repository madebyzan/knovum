<script setup lang="ts">
import { difference, isEqual } from "es-toolkit";
import { computed } from "vue";

import type { PluginInspection } from "../../../../shared/contracts/generated/extensions/PluginInspection";
const props = defineProps<{ before: PluginInspection; after: PluginInspection }>();
function componentKey(component: PluginInspection["components"][number]) {
  return `${component.kind}:${component.name}`;
}

const changes = computed(() => {
  const beforeKeys = props.before.components.map(componentKey);
  const afterKeys = props.after.components.map(componentKey);
  return {
    added: difference(afterKeys, beforeKeys),
    removed: difference(beforeKeys, afterKeys),
    connectorsChanged: !isEqual(props.before.connectors, props.after.connectors),
  };
});
</script>

<template>
  <section class="space-y-2 text-caption" data-testid="plugin-revision-changes">
    <p>
      {{ $t("extensions.plugins.update.revisionChange") }}: {{ before.sourceRevision }} →
      {{ after.sourceRevision }}
    </p>
    <p v-if="changes.added.length">
      {{ $t("extensions.plugins.update.added") }}: {{ changes.added.join(", ") }}
    </p>
    <p v-if="changes.removed.length">
      {{ $t("extensions.plugins.update.removed") }}: {{ changes.removed.join(", ") }}
    </p>
    <div v-if="changes.connectorsChanged" class="space-y-1">
      <p>{{ $t("extensions.connectors.changes") }}</p>
      <pre class="max-h-48 overflow-auto whitespace-pre-wrap">{{
        JSON.stringify(before.connectors, null, 2)
      }}</pre>
      <pre class="max-h-48 overflow-auto whitespace-pre-wrap">{{
        JSON.stringify(after.connectors, null, 2)
      }}</pre>
    </div>
  </section>
</template>
