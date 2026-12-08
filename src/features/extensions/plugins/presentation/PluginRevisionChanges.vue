<script setup lang="ts">
import { isEqual } from "es-toolkit";
import { computed } from "vue";

import type { PluginInspection } from "../../../../shared/contracts/generated/extensions/PluginInspection";
const props = defineProps<{ before: PluginInspection; after: PluginInspection }>();
const changes = computed(() => {
  const beforeByKey = new Map(
    props.before.components.map((component) => [`${component.kind}:${component.name}`, component]),
  );
  const afterByKey = new Map(
    props.after.components.map((component) => [`${component.kind}:${component.name}`, component]),
  );
  return {
    added: [...afterByKey.keys()].filter((key) => !beforeByKey.has(key)),
    removed: [...beforeByKey.keys()].filter((key) => !afterByKey.has(key)),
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
