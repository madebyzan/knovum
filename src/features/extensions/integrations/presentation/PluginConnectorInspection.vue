<script setup lang="ts">
import { Plug } from "@lucide/vue";
import { computed } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { usePluginLabels } from "../../../../foundation/extensions/plugin-labels";
import type { ConnectorDefinition } from "../../../../shared/contracts/generated/extensions/ConnectorDefinition";
import UiButton from "../../../../shared/ui/UiButton.vue";
import McpConnectionSettings from "../../mcp-servers/presentation/McpConnectionSettings.vue";
import type { ExtensionDestination } from "../../navigation/extension-destination";
import ExtensionInspectionHeader from "../../presentation/ExtensionInspectionHeader.vue";
import { useExtensionInventory } from "../use-extension-inventory";
import ConnectorAuthorization from "./ConnectorAuthorization.vue";
import PluginConnectorConfiguration from "./PluginConnectorConfiguration.vue";

const props = defineProps<{ connector: ConnectorDefinition }>();
const emit = defineEmits<{ navigate: [destination: ExtensionDestination] }>();
const { plugins, connections, pluginById } = useExtensionInventory();
const plugin = computed(() =>
  props.connector.pluginId ? pluginById.value.get(props.connector.pluginId) : undefined,
);
const connectorConnections = computed(() =>
  (connections.data.value ?? []).filter((connection) => connection.connectorId === props.connector.id),
);
const shouldConfigureEndpoint = computed(
  () =>
    !props.connector.endpoint ||
    props.connector.endpoint.type === "stdio" ||
    props.connector.endpoint.allowLocalNetwork,
);
const { describePlugin } = usePluginLabels();
const description = computed(() =>
  plugin.value?.source.type === "bundled"
    ? describePlugin(plugin.value.source, plugin.value.revision.manifest.name, props.connector.description)
        .description
    : props.connector.description,
);
const error = computed(() => plugins.error.value || connections.error.value);
</script>

<template>
  <section class="space-y-6" :data-testid="`plugin-connector-inspection-${connector.id}`">
    <ExtensionInspectionHeader
      :name="connector.name"
      :description="description"
      :icon="Plug"
      @back="emit('navigate', { tab: 'connectors' })"
    >
      <template #status>
        <p v-if="plugin && !plugin.enabled" class="mt-2 text-caption text-fg-warning">
          {{ $t("extensions.overview.pluginPaused") }}
        </p>
      </template>
      <UiButton
        v-if="connector.pluginId"
        size="sm"
        variant="ghost"
        @click="emit('navigate', { tab: 'plugins', id: connector.pluginId })"
        >{{ $t("extensions.overview.sourcePlugin") }}</UiButton
      >
    </ExtensionInspectionHeader>
    <p v-if="error" role="alert" class="text-caption text-fg-danger">{{ getErrorMessage(error) }}</p>
    <PluginConnectorConfiguration v-if="shouldConfigureEndpoint" :connector="connector" />
    <section v-if="connector.endpoint && connector.authorization.type !== 'none'" class="space-y-3">
      <h3 class="border-b border-stroke-divider pb-2 text-body font-medium">
        {{ $t("extensions.connectors.connection") }}
      </h3>
      <ConnectorAuthorization :connector="connector" />
    </section>
    <section v-if="connector.endpoint && connectorConnections.length === 1" class="space-y-3">
      <h3 class="text-body font-medium">{{ $t("extensions.connectors.access") }}</h3>
      <McpConnectionSettings :connection="connectorConnections[0]!" :connector="connector" />
    </section>
    <p
      v-else-if="!connections.isPending.value && !connections.error.value"
      role="alert"
      class="text-caption text-fg-warning"
    >
      {{ $t("extensions.connectors.configurationRequired") }}
    </p>
  </section>
</template>
