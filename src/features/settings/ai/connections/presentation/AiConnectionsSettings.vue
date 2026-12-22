<script setup lang="ts">
import { Plus, Server, Sparkles } from "@lucide/vue";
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
import AiTargetDeleteCascadeDialog from "../../models/presentation/AiTargetDeleteCascadeDialog.vue";
import { detectLocalOllamaModels, resolveProviderDescriptor } from "../../providers";
import { LOGO_BY_PROVIDER } from "../provider-logos";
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
const activeConnection = computed(
  () => props.connections.find(({ id }) => id === activeConnectionId.value) ?? props.connections[0],
);

const ollamaProvider = computed(() => props.providers.find(({ id }) => id === "ollama"));
const hasOllamaConnection = computed(() => props.connections.some(({ provider }) => provider === "ollama"));
const ollamaProbe = useQuery({
  queryKey: ["integrations", "local-ollama-models"] as const,
  queryFn: detectLocalOllamaModels,
  enabled: computed(() => Boolean(ollamaProvider.value) && !hasOllamaConnection.value),
  staleTime: 30_000,
  retry: false,
});
const detectedOllamaModels = computed(() => ollamaProbe.data.value ?? []);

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
      provider: "ollama",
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
    if (!activeConnectionId.value || !ids.includes(activeConnectionId.value))
      activeConnectionId.value = ids[0];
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
        >
          <Plus class="size-4" />{{ t("settings.ai.connections.add") }}
        </UiButton>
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

    <div v-if="connections.length" class="flex flex-col gap-3 md:flex-row md:items-start">
      <nav
        :aria-label="t('settings.ai.connections.title')"
        class="w-full shrink-0 space-y-3 rounded-panel border border-stroke-default bg-surface-panel p-2 md:w-56"
      >
        <div v-for="plane in connectionPlanes" :key="plane.key" class="space-y-0.5">
          <p class="px-2 py-1 text-caption-sm font-medium text-fg-tertiary">
            {{ t(plane.labelKey) }}
          </p>
          <button
            v-for="connection in plane.items"
            :key="connection.id"
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors"
            :class="
              activeConnection?.id === connection.id
                ? 'bg-surface-raised text-fg-primary shadow-control'
                : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
            "
            @click="activeConnectionId = connection.id"
          >
            <img
              v-if="LOGO_BY_PROVIDER[connection.provider]"
              :src="LOGO_BY_PROVIDER[connection.provider]?.src"
              alt=""
              class="size-4 shrink-0 object-contain"
              :class="LOGO_BY_PROVIDER[connection.provider]?.monochrome && 'dark:invert'"
            />
            <Server v-else class="size-4 shrink-0 text-fg-tertiary" />
            <span class="min-w-0 flex-1 truncate text-label" :class="!connection.enabled && 'opacity-50'">
              {{ connection.name }}
            </span>
            <span class="text-caption-sm text-fg-tertiary tabular-nums">{{ connection.models.length }}</span>
          </button>
        </div>
      </nav>

      <div class="min-w-0 flex-1">
        <AiConnectionConfiguration
          v-if="activeConnection"
          :connection="activeConnection"
          :all-connections="connections"
          :provider="resolveProviderDescriptor(providers, activeConnection.provider)"
          :providers="providers"
          :busy="busy"
          :defaults="defaults"
          :create-model-request="
            requestedConnectionId === activeConnection.id ? createModelRequest : undefined
          "
          @edit="openConnection(activeConnection.id)"
          @remove="removeConnection(activeConnection)"
          @toggle-enabled="toggleEnabled(activeConnection, $event)"
        />
      </div>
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
