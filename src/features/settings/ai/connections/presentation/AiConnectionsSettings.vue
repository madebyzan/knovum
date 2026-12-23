<script setup lang="ts">
import { Plus, Sparkles } from "@lucide/vue";
import { useQuery } from "@tanstack/vue-query";
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { availableModelTargets } from "../../../../../foundation/ai/ai-execution";
import type { AiModelSettings } from "../../../../../foundation/ai/schema/model-settings";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ModelKind } from "../../../../../shared/contracts/generated/ai/ModelKind";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiSettingsSection from "../../../../../shared/ui/UiSettingsSection.vue";
import AiTargetDeleteCascadeDialog from "../../models/presentation/AiTargetDeleteCascadeDialog.vue";
import { detectLocalOllamaModels, resolveProviderDescriptor } from "../../providers";
import { useAiConnectionEditing } from "../use-ai-connection-editing";
import AiConnectionConfiguration from "./AiConnectionConfiguration.vue";
import AiConnectionEditor from "./AiConnectionEditor.vue";

const props = defineProps<{
  connections: readonly AiConnectionSettings[];
  defaults: AiModelSettings["defaults"];
  providers: readonly ProviderDescriptor[];
  createModelRequest?: { purpose: RoutingPurpose } | undefined;
}>();
const { t } = useI18n();

const {
  selectedId,
  activeConnectionId,
  dirty,
  busy,
  error,
  editing,
  pendingDelete,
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

function requiredKindForPurpose(purpose: RoutingPurpose): ModelKind {
  if (purpose === "image-generation") return "image";
  if (purpose === "video-generation") return "video";
  return "chat";
}

const requestedConnectionId = computed(() => {
  const purpose = props.createModelRequest?.purpose;
  if (!purpose) return undefined;
  const requiredKind = requiredKindForPurpose(purpose);
  return props.connections.find(
    ({ provider, enabled }) =>
      enabled &&
      resolveProviderDescriptor(props.providers, provider).supportedModelKinds.includes(requiredKind),
  )?.id;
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

const ollamaProvider = computed(() =>
  props.providers.find((provider) => provider.chatProtocol === "ollama"),
);
const hasOllamaConnection = computed(() =>
  props.connections.some(
    ({ provider }) => resolveProviderDescriptor(props.providers, provider).chatProtocol === "ollama",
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
    kind: "chat" as const,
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

const replacementOptions = computed(() => {
  const deletingId = pendingDelete.value?.connection.id;
  return availableModelTargets({ connections: [...props.connections] }).filter(
    ({ target }) => target.connectionId !== deletingId,
  );
});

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
watch(
  () => props.createModelRequest,
  (request) => {
    if (!request) return;
    if (requestedConnectionId.value) activeConnectionId.value = requestedConnectionId.value;
    else openConnection(null);
  },
);
</script>

<template>
  <section id="settings-ai-providers" tabindex="-1" class="min-w-0 outline-none">
    <div class="mb-4 flex items-center justify-between gap-4">
      <h2 class="text-title-sm font-semibold tracking-title text-fg-primary">
        {{ t("settings.ai.connections.title") }}
      </h2>
      <div class="flex shrink-0 items-center gap-2">
        <UiButton
          v-if="!hasOllamaConnection && detectedOllamaModels.length"
          size="sm"
          variant="secondary"
          :disabled="busy"
          @click="connectDetectedOllama"
        >
          <Sparkles class="size-3.5 text-fg-accent" />{{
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
            :provider="resolveProviderDescriptor(providers, connection.provider)"
            :providers="providers"
            :expanded="activeConnectionId === connection.id"
            :busy="busy"
            :defaults="defaults"
            :create-model-request="
              requestedConnectionId === connection.id ? createModelRequest : undefined
            "
            @toggle-expand="toggleExpanded(connection.id)"
            @edit="openConnection(connection.id)"
            @remove="removeConnection(connection)"
            @toggle-enabled="toggleEnabled(connection, $event)"
          />
        </div>
      </UiSettingsSection>
    </div>

    <p
      v-else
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
      :replacement-options="replacementOptions"
      :busy="busy"
      @confirm="confirmCascadeDelete"
    />
  </section>
</template>
