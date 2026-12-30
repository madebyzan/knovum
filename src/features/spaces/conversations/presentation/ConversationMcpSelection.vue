<script setup lang="ts">
import { Check } from "@lucide/vue";
import { computed } from "vue";

import type { AgentExtensionSelection } from "../../../../shared/contracts/generated/extensions/AgentExtensionSelection";
import type { McpConnection } from "../../../../shared/contracts/generated/extensions/McpConnection";
import ConversationConnectionSelection from "./ConversationConnectionSelection.vue";

const selection = defineModel<AgentExtensionSelection>({ required: true });
const props = defineProps<{ connections: McpConnection[]; disabled: boolean }>();

const selectedConnections = computed(() =>
  props.connections.filter((connection) => isConnectionSelected(connection.id)),
);

function isConnectionSelected(connectionId: string) {
  return selection.value.connections.some((connection) => connection.connectionId === connectionId);
}

function describeConnection(connection: McpConnection) {
  return connection.tools
    .filter((tool) => tool.policy !== "deny")
    .map((tool) => tool.name)
    .join(" · ");
}

function toggleConnection(connection: McpConnection) {
  const id = connection.id;
  const selected = isConnectionSelected(id);
  selection.value = {
    ...selection.value,
    connections: selected
      ? selection.value.connections.filter((candidate) => candidate.connectionId !== id)
      : [
          ...selection.value.connections,
          {
            connectionId: id,
            toolNames: connection.tools.filter((tool) => tool.policy !== "deny").map((tool) => tool.name),
            resourceUris: [],
            resourceTemplates: [],
            promptNames: [],
          },
        ],
  };
}
</script>

<template>
  <section v-if="connections.length">
    <h3 class="px-2.5 pt-1.5 pb-1 text-caption-sm font-medium text-fg-tertiary">
      {{ $t("extensions.overview.connectors") }}
    </h3>
    <button
      v-for="connection in connections"
      :key="connection.id"
      type="button"
      role="checkbox"
      :disabled="disabled"
      :aria-checked="isConnectionSelected(connection.id)"
      :title="describeConnection(connection) || undefined"
      class="flex min-h-interaction w-full cursor-default items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors duration-100 outline-none hover:bg-surface-control-hover focus-visible:bg-surface-control-hover disabled:opacity-40"
      @click="toggleConnection(connection)"
    >
      <span class="min-w-0 flex-1 truncate text-label text-fg-primary">{{ connection.name }}</span>
      <Check
        v-if="isConnectionSelected(connection.id)"
        class="size-3.5 shrink-0 text-fg-primary"
        :stroke-width="2"
      />
    </button>
    <ConversationConnectionSelection
      v-for="connection in selectedConnections"
      :key="connection.id"
      v-model="selection"
      :connection="connection"
      :disabled="disabled"
    />
  </section>
</template>
