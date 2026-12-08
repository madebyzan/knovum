<script setup lang="ts">
import { Compass, Plug, Plus, Server } from "@lucide/vue";
import { computed } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { usePluginLabels } from "../../../../foundation/extensions/plugin-labels";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiSettingsHeaderActions from "../../../../shared/ui/UiSettingsHeaderActions.vue";
import UiSettingsSection from "../../../../shared/ui/UiSettingsSection.vue";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
import McpConnectionEnablement from "../../mcp-servers/presentation/McpConnectionEnablement.vue";
import McpConnectionInspection from "../../mcp-servers/presentation/McpConnectionInspection.vue";
import McpServerCreation from "../../mcp-servers/presentation/McpServerCreation.vue";
import type { ExtensionDestination } from "../../navigation/extension-destination";
import { matchesExtensionSearch, normalizeExtensionSearch } from "../../navigation/extension-search";
import ExtensionAvailability from "../../presentation/ExtensionAvailability.vue";
import ExtensionEmptyState from "../../presentation/ExtensionEmptyState.vue";
import ExtensionIdentity from "../../presentation/ExtensionIdentity.vue";
import { useExtensionInventory } from "../use-extension-inventory";
import ConnectorServiceSettings from "./ConnectorServiceSettings.vue";
import PluginConnectorInspection from "./PluginConnectorInspection.vue";

const props = withDefaults(
  defineProps<{
    search?: string;
    connectionId?: string | undefined;
    connectorId?: string | undefined;
    action?: "create" | undefined;
  }>(),
  { search: "" },
);
const emit = defineEmits<{ navigate: [destination: ExtensionDestination] }>();
const { connectors, connections, pluginById, error, isLoading } = useExtensionInventory();
const { describePlugin } = usePluginLabels();

const pluginConnectors = computed(() =>
  (connectors.data.value ?? []).filter(
    (connector) => connector.pluginId !== null && pluginById.value.has(connector.pluginId),
  ),
);
const standaloneConnectorById = computed(
  () =>
    new Map(
      (connectors.data.value ?? [])
        .filter((connector) => connector.pluginId === null)
        .map((connector) => [connector.id, connector]),
    ),
);
const connectionByConnectorId = computed(
  () => new Map((connections.data.value ?? []).map((connection) => [connection.connectorId, connection])),
);
const query = computed(() => normalizeExtensionSearch(props.search));

const visiblePluginConnectors = computed(() =>
  pluginConnectors.value
    .map((connector) => {
      const owner = pluginById.value.get(connector.pluginId!)!;
      const ownerLabel = describePlugin(
        owner.source,
        owner.revision.manifest.name,
        owner.revision.manifest.description,
      );
      const description =
        owner.source.type === "bundled"
          ? describePlugin(owner.source, owner.revision.manifest.name, connector.description).description
          : connector.description;
      return {
        connector,
        owner,
        ownerName: ownerLabel.name,
        description,
        connection: connectionByConnectorId.value.get(connector.id),
      };
    })
    .filter(({ connector, ownerName, description }) =>
      matchesExtensionSearch([connector.name, ownerName, description], query.value),
    ),
);

const visibleStandaloneConnections = computed(() =>
  (connections.data.value ?? [])
    .filter((connection) => standaloneConnectorById.value.has(connection.connectorId))
    .map((connection) => ({
      connection,
      connector: standaloneConnectorById.value.get(connection.connectorId)!,
    }))
    .filter(({ connection, connector }) =>
      matchesExtensionSearch([connection.name, connector.name, connector.description], query.value),
    ),
);

const selectedPluginConnector = computed(() =>
  pluginConnectors.value.find((connector) => connector.id === props.connectorId),
);
const selectedStandaloneConnector = computed(() =>
  props.connectorId ? standaloneConnectorById.value.get(props.connectorId) : undefined,
);
const selectedConnection = computed(() =>
  connections.data.value?.find(
    (connection) =>
      connection.id === props.connectionId && standaloneConnectorById.value.has(connection.connectorId),
  ),
);
const selectedConnectionConnector = computed(() =>
  selectedConnection.value
    ? standaloneConnectorById.value.get(selectedConnection.value.connectorId)
    : undefined,
);
const isBrowsing = computed(() => !(props.connectionId || props.connectorId || props.action));
const hasVisibleItems = computed(
  () => visiblePluginConnectors.value.length > 0 || visibleStandaloneConnections.value.length > 0,
);
</script>

<template>
  <section class="space-y-4">
    <UiSettingsHeaderActions v-if="isBrowsing">
      <UiButton
        size="sm"
        data-testid="add-mcp-server"
        @click="emit('navigate', { tab: 'connectors', action: 'create' })"
        ><Plus class="size-4" />{{ $t("extensions.connections.addServer") }}</UiButton
      >
    </UiSettingsHeaderActions>
    <p v-if="error" role="alert" class="text-body text-fg-danger">{{ getErrorMessage(error) }}</p>
    <McpServerCreation v-if="action === 'create'" @navigate="emit('navigate', $event)" />
    <PluginConnectorInspection
      v-else-if="selectedPluginConnector"
      :key="selectedPluginConnector.id"
      :connector="selectedPluginConnector"
      @navigate="emit('navigate', $event)"
    />
    <ConnectorServiceSettings
      v-else-if="selectedStandaloneConnector"
      :key="selectedStandaloneConnector.id"
      :connector-id="selectedStandaloneConnector.id"
      @navigate="emit('navigate', $event)"
    />
    <McpConnectionInspection
      v-else-if="selectedConnection && selectedConnectionConnector"
      :connection="selectedConnection"
      :connector="selectedConnectionConnector"
      @navigate="emit('navigate', $event)"
    />
    <div
      v-else-if="isLoading"
      role="status"
      class="flex items-center justify-center gap-2 py-12 text-body text-fg-secondary"
    >
      <UiSpinner class="size-4" />{{ $t("common.loading") }}
    </div>
    <ExtensionEmptyState
      v-else-if="(connectionId || connectorId) && !error"
      :title="$t('extensions.overview.notFound.title')"
      :description="$t('extensions.overview.notFound.description')"
      ><UiButton @click="emit('navigate', { tab: 'connectors' })">{{
        $t("extensions.overview.back")
      }}</UiButton></ExtensionEmptyState
    >
    <template v-else-if="isBrowsing">
      <p class="text-caption text-fg-secondary">{{ $t("extensions.connectors.description") }}</p>
      <ExtensionEmptyState
        v-if="!error && !hasVisibleItems"
        :title="$t(search ? 'common.search.empty' : 'extensions.connectors.empty.title')"
        :description="$t(search ? 'common.search.hint' : 'extensions.connectors.empty.description')"
      >
        <div v-if="!search" class="mt-4 flex flex-wrap justify-center gap-2">
          <UiButton size="sm" @click="emit('navigate', { tab: 'connectors', action: 'create' })"
            ><Plus class="size-4" />{{ $t("extensions.connections.addServer") }}</UiButton
          >
          <UiButton
            size="sm"
            variant="ghost"
            data-testid="browse-connector-plugins"
            @click="emit('navigate', { tab: 'plugins', action: 'browse' })"
            ><Compass class="size-4" />{{ $t("extensions.plugins.discovery.title") }}</UiButton
          >
        </div>
      </ExtensionEmptyState>
      <UiSettingsSection v-if="hasVisibleItems">
        <div class="divide-y divide-stroke-divider px-4">
          <ExtensionIdentity
            v-for="{ connector, owner, ownerName, description, connection } in visiblePluginConnectors"
            :key="`plugin:${connector.id}`"
            :name="connector.name"
            :description="description"
            :icon="Plug"
            :data-testid="`connector-item-${connector.id}`"
            :muted="!owner.enabled"
            @inspect="emit('navigate', { tab: 'connectors', connectorId: connector.id })"
          >
            <template #status>
              <span class="mt-1 block text-caption text-fg-tertiary">{{
                $t("extensions.connectors.pluginSource", { name: ownerName })
              }}</span>
              <ExtensionAvailability
                v-if="connection"
                class="mt-0.5"
                kind="connections"
                :extension-id="connection.id"
                :enabled="owner.enabled"
                :plugin-id="connector.pluginId"
              />
            </template>
            <UiButton
              size="sm"
              variant="ghost"
              @click="emit('navigate', { tab: 'connectors', connectorId: connector.id })"
              >{{ $t("common.configure") }}</UiButton
            >
          </ExtensionIdentity>
          <ExtensionIdentity
            v-for="{ connection, connector } in visibleStandaloneConnections"
            :key="`custom:${connection.id}`"
            :name="connection.name"
            :description="connector.name"
            :icon="Server"
            :muted="!connection.enabled"
            :data-testid="`mcp-server-${connection.id}`"
            @inspect="emit('navigate', { tab: 'connectors', id: connection.id })"
          >
            <template #status>
              <ExtensionAvailability
                class="mt-1"
                kind="connections"
                :extension-id="connection.id"
                :enabled="connection.enabled"
                :plugin-id="null"
              />
            </template>
            <UiButton
              size="sm"
              variant="ghost"
              @click="emit('navigate', { tab: 'connectors', id: connection.id })"
              >{{ $t("common.configure") }}</UiButton
            >
            <McpConnectionEnablement :connection="connection" :configured="Boolean(connector.endpoint)" />
          </ExtensionIdentity>
        </div>
      </UiSettingsSection>
    </template>
  </section>
</template>
