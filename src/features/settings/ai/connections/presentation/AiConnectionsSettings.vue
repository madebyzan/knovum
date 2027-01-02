<script setup lang="ts">
import { CloudOff, Plug, Plus, RefreshCw } from "@lucide/vue";
import { useQuery } from "@tanstack/vue-query";
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";

import { compatibleReplacementTargets, type RoutingSlotKey } from "../../../../../foundation/ai/ai-execution";
import type { ExecutionTargetOption } from "../../../../../foundation/ai/ai-target-collection";
import type { AiModelSettings } from "../../../../../foundation/ai/schema/model-settings";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ExternalAgentSettings } from "../../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import { toast } from "../../../../../shared/ui/toast";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiSettingsSection from "../../../../../shared/ui/UiSettingsSection.vue";
import AiTargetDeleteCascadeDialog from "../../models/presentation/AiTargetDeleteCascadeDialog.vue";
import { detectLocalOllamaModels, resolveProviderDescriptor } from "../../providers";
import { useAiConnectionEditing } from "../use-ai-connection-editing";
import AiConnectionConfiguration from "./AiConnectionConfiguration.vue";
import AiConnectionEditor from "./AiConnectionEditor.vue";

const props = defineProps<{
  connections: readonly AiConnectionSettings[];
  desktopAgents?: readonly ExternalAgentSettings[] | undefined;
  defaults: AiModelSettings["defaults"];
  providers: readonly ProviderDescriptor[];
  syncingCatalog?: boolean | undefined;
}>();
const emit = defineEmits<{ syncCatalog: [] }>();
const { t } = useI18n();

const {
  selectedId,
  activeConnectionId,
  dirty,
  busy,
  error,
  editing,
  pendingDelete,
  connectionRevisions,
  openConnection,
  requestClose,
  saveConnection,
  toggleEnabled,
  removeConnection,
  confirmCascadeDelete,
} = useAiConnectionEditing({
  connections: () => props.connections,
  defaults: () => props.defaults,
  providersAvailable: () => Boolean(props.providers.length),
});

const connectionPlanes = computed(() => {
  const cloud = props.connections.filter(
    (connection) => !resolveProviderDescriptor(props.providers, connection.provider).isLocal,
  );
  const local = props.connections.filter(
    (connection) => resolveProviderDescriptor(props.providers, connection.provider).isLocal,
  );
  return [
    { key: "cloud", labelKey: "settings.ai.connections.planes.cloud", items: cloud },
    { key: "local", labelKey: "settings.ai.connections.planes.local", items: local },
  ].filter((group) => group.items.length > 0);
});

const ollamaProvider = computed(() => props.providers.find((provider) => provider.textProtocol === "ollama"));
const hasOllamaConnection = computed(() =>
  props.connections.some(
    ({ provider }) => resolveProviderDescriptor(props.providers, provider).textProtocol === "ollama",
  ),
);
const ollamaProbe = useQuery({
  queryKey: ["integrations", "local-ollama-models"] as const,
  queryFn: detectLocalOllamaModels,
  enabled: computed(() => Boolean(ollamaProvider.value) && !hasOllamaConnection.value),
  staleTime: 30_000,
  retry: false,
});
const detectedOllamaModels = computed(() => ollamaProbe.data.value ?? []);

function toggleExpanded(connectionId: string) {
  activeConnectionId.value = activeConnectionId.value === connectionId ? undefined : connectionId;
}

async function connectDetectedOllama() {
  const provider = ollamaProvider.value;
  if (!provider || !detectedOllamaModels.value.length || busy.value) return;
  const models = detectedOllamaModels.value.map((name) => ({
    id: crypto.randomUUID(),
    name,
    model: name,
    kind: "text" as const,
    traits: ["tools"] as const,
  }));
  await saveConnection({
    connection: {
      id: crypto.randomUUID(),
      name: provider.displayName,
      provider: provider.id,
      baseUrl: provider.defaultBaseUrl,
      enabled: true,
      models: models.map((item) => ({ ...item, traits: [...item.traits] })),
    },
    secret: undefined,
  });
  if (!error.value) {
    toast.success(t("settings.ai.connections.ollamaConnected", { count: models.length }));
  }
}

const dialogOpen = computed({
  get: () => selectedId.value !== undefined,
  set: (value: boolean) => {
    if (!value) void requestClose();
  },
});
const cascadeOpen = computed({
  get: () => pendingDelete.value !== undefined,
  set: (value: boolean) => {
    if (!value) pendingDelete.value = undefined;
  },
});

const slotReplacementOptions = computed<Partial<Record<RoutingSlotKey, readonly ExecutionTargetOption[]>>>(
  () => {
    const pending = pendingDelete.value;
    if (!pending) return {};
    const result: Partial<Record<RoutingSlotKey, readonly ExecutionTargetOption[]>> = {};
    for (const slot of pending.affectedSlots) {
      result[slot] = compatibleReplacementTargets(
        { connections: [...props.connections], desktopAgents: [...(props.desktopAgents ?? [])] },
        [slot],
        { excludeConnectionId: pending.connection.id, providers: props.providers },
      );
    }
    return result;
  },
);

watch(
  () => props.connections.map(({ id }) => id),
  (ids) => {
    if (activeConnectionId.value === undefined && ids.length) {
      activeConnectionId.value =
        props.connections.find((connection) => connection.models.length > 0)?.id ?? ids[0];
    } else if (activeConnectionId.value && !ids.includes(activeConnectionId.value)) {
      activeConnectionId.value = ids[0];
    }
  },
  { immediate: true },
);
</script>

<template>
  <section id="settings-ai-providers" tabindex="-1" class="min-w-0 outline-none">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-4">
      <p class="max-w-xl text-body text-fg-secondary">
        {{ t("settings.ai.overview.description") }}
      </p>
      <div class="flex shrink-0 items-center gap-2">
        <UiButton
          v-if="!hasOllamaConnection && detectedOllamaModels.length"
          size="sm"
          variant="secondary"
          :disabled="busy"
          @click="connectDetectedOllama"
        >
          <Plug class="size-3.5 text-fg-accent" />{{
            t("settings.ai.connections.connectOllama", { count: detectedOllamaModels.length })
          }}
        </UiButton>
        <UiButton
          id="settings-ai-create-trigger"
          size="sm"
          variant="secondary"
          :disabled="busy || !providers.length"
          @click="openConnection(null)"
        >
          <Plus class="size-3.5" />{{ t("settings.ai.connections.add") }}
        </UiButton>
      </div>
    </div>

    <div
      v-if="!providers.length"
      data-testid="providers-registry-empty"
      role="status"
      class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-stroke-default bg-surface-raised px-4 py-3.5"
    >
      <div class="flex min-w-0 flex-1 items-start gap-2.5">
        <CloudOff class="mt-0.5 size-4 shrink-0 text-fg-tertiary" aria-hidden="true" />
        <div class="min-w-0 space-y-0.5">
          <p class="text-label font-medium text-fg-primary">
            {{ t("settings.ai.connections.catalogUnavailable.title") }}
          </p>
          <p class="text-caption text-fg-secondary">
            {{ t("settings.ai.connections.catalogUnavailable.description") }}
          </p>
        </div>
      </div>
      <UiButton
        size="sm"
        variant="secondary"
        :disabled="syncingCatalog ?? false"
        data-testid="providers-registry-sync-trigger"
        @click="emit('syncCatalog')"
      >
        <RefreshCw class="size-3.5" :class="syncingCatalog && 'animate-spin'" />
        {{ t("settings.ai.connections.syncCatalog") }}
      </UiButton>
    </div>

    <p
      v-if="ollamaProbe.isError.value"
      data-testid="ollama-detect-error"
      role="alert"
      class="mb-3 px-0.5 text-caption text-fg-danger"
    >
      {{ getErrorMessage(ollamaProbe.error.value) }}
    </p>

    <div v-if="connections.length" class="space-y-5">
      <UiSettingsSection v-for="plane in connectionPlanes" :key="plane.key" :title="t(plane.labelKey)">
        <div class="divide-y divide-stroke-divider">
          <AiConnectionConfiguration
            v-for="connection in plane.items"
            :key="connection.id"
            :connection="connection"
            :all-connections="connections"
            :desktop-agents="desktopAgents"
            :provider="resolveProviderDescriptor(providers, connection.provider)"
            :providers="providers"
            :expanded="activeConnectionId === connection.id"
            :busy="busy"
            :defaults="defaults"
            :credential-revision="connectionRevisions[connection.id] ?? 0"
            @toggle-expand="toggleExpanded(connection.id)"
            @edit="openConnection(connection.id)"
            @remove="removeConnection(connection)"
            @toggle-enabled="toggleEnabled(connection, $event)"
          />
        </div>
      </UiSettingsSection>
    </div>

    <p
      v-else-if="providers.length"
      class="rounded-panel border border-stroke-default bg-surface-raised px-5 py-6 text-caption text-fg-secondary"
    >
      {{ t("settings.ai.connections.empty") }}
    </p>

    <p v-if="error && selectedId === undefined" class="px-1 py-2 text-caption text-fg-danger" role="alert">
      {{ error }}
    </p>

    <AiConnectionEditor
      v-if="selectedId === null || editing"
      :key="selectedId ?? 'new'"
      v-model:open="dialogOpen"
      :connection="editing"
      :providers="providers"
      :busy="busy"
      :error="error"
      @dirty="dirty = $event"
      @save="saveConnection"
    />

    <AiTargetDeleteCascadeDialog
      v-if="pendingDelete"
      v-model:open="cascadeOpen"
      :target-name="pendingDelete.connection.name"
      :affected-slots="pendingDelete.affectedSlots"
      :slot-replacement-options="slotReplacementOptions"
      :busy="busy"
      @confirm="confirmCascadeDelete"
    />
  </section>
</template>
