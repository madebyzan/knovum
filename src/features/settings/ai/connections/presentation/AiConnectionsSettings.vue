<script setup lang="ts">
import { Plus, Sparkles } from "@lucide/vue";
import { useQuery } from "@tanstack/vue-query";
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { detectLocalOllamaModels, requireProvider } from "../../../../../foundation/ai/providers";
import type { AiModelSettings } from "../../../../../foundation/ai/schema/model-settings";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import { routingCapabilities } from "../../../../../shared/contracts/generated/core/contract-values";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import { buildOllamaDetectedModels, filterOllamaChatModelNames } from "../ollama-detected-models";
import { useAiConnectionEditing } from "../use-ai-connection-editing";
import AiConnectionConfiguration from "./AiConnectionConfiguration.vue";
import AiConnectionEditor from "./AiConnectionEditor.vue";

const props = defineProps<{
  connections: readonly AiConnectionSettings[];
  protectedConnectionIds: readonly string[];
  defaults: AiModelSettings["defaults"];
  providers: readonly ProviderDescriptor[];
  createModelRequest?: { purpose: RoutingPurpose } | undefined;
}>();
const { t } = useI18n();
const {
  selectedId,
  dirty,
  busy,
  error,
  expandedId,
  editing,
  openConnection,
  requestClose,
  saveConnection,
  removeConnection,
} = useAiConnectionEditing({
  connections: () => props.connections,
  protectedConnectionIds: () => props.protectedConnectionIds,
  providersAvailable: () => Boolean(props.providers.length),
});
const requestedConnectionId = computed(() => {
  const purpose = props.createModelRequest?.purpose;
  return purpose
    ? props.connections.find(({ provider }) =>
        requireProvider(props.providers, provider).capabilities.includes(routingCapabilities[purpose]),
      )?.id
    : undefined;
});
const ollamaProvider = computed(() => props.providers.find(({ id }) => id === "ollama"));
const hasOllamaConnection = computed(() => props.connections.some(({ provider }) => provider === "ollama"));
const ollamaProbe = useQuery({
  queryKey: ["integrations", "local-ollama-models"] as const,
  queryFn: detectLocalOllamaModels,
  enabled: computed(() => Boolean(ollamaProvider.value) && !hasOllamaConnection.value),
  staleTime: 30_000,
  retry: false,
});
const detectedOllamaModels = computed(() => filterOllamaChatModelNames(ollamaProbe.data.value ?? []));

async function connectDetectedOllama() {
  const provider = ollamaProvider.value;
  if (!provider || !detectedOllamaModels.value.length || busy.value) return;
  const models = buildOllamaDetectedModels(detectedOllamaModels.value, provider);
  if (!models.length) return;
  await saveConnection({
    connection: {
      id: crypto.randomUUID(),
      name: provider.displayName,
      provider: "ollama",
      baseUrl: provider.defaultBaseUrl,
      models,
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
watch(
  () => props.connections.map(({ id }) => id),
  (ids) => {
    if (!expandedId.value || !ids.includes(expandedId.value)) expandedId.value = ids[0];
  },
  { immediate: true },
);

watch(
  () => props.createModelRequest,
  (request) => {
    if (!request) return;
    if (requestedConnectionId.value) expandedId.value = requestedConnectionId.value;
    else openConnection(null);
  },
);
</script>

<template>
  <section id="settings-ai-providers" tabindex="-1" class="min-w-0 outline-none">
    <header class="mb-3 flex items-end justify-between gap-4 px-0.5">
      <div>
        <h2 class="text-title-sm font-semibold tracking-title text-fg-primary">
          {{ t("settings.ai.connections.title") }}
        </h2>
        <p class="mt-1 text-caption text-fg-secondary">{{ t("settings.ai.connections.description") }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <UiButton
          v-if="!hasOllamaConnection && detectedOllamaModels.length"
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
          variant="secondary"
          :disabled="busy || !providers.length"
          @click="openConnection(null)"
          ><Plus class="size-4" />{{ t("settings.ai.connections.add") }}</UiButton
        >
      </div>
    </header>
    <p
      v-if="ollamaProbe.isError.value"
      data-testid="ollama-detect-error"
      role="alert"
      class="mb-2.5 px-0.5 text-caption text-fg-danger"
    >
      {{ getErrorMessage(ollamaProbe.error.value) }}
    </p>
    <div v-if="connections.length" class="grid gap-2.5">
      <AiConnectionConfiguration
        v-for="connection in connections"
        :key="connection.id"
        :connection="connection"
        :provider="requireProvider(providers, connection.provider)"
        :providers="providers"
        :expanded="expandedId === connection.id"
        :busy="busy"
        :protected="protectedConnectionIds.includes(connection.id)"
        :defaults="defaults"
        :create-model-request="requestedConnectionId === connection.id ? createModelRequest : undefined"
        @toggle="expandedId = expandedId === connection.id ? undefined : connection.id"
        @edit="openConnection(connection.id)"
        @remove="removeConnection(connection)"
      />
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
  </section>
</template>
