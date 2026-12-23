<script setup lang="ts">
import { Pencil, Plus, RefreshCw, Trash2 } from "@lucide/vue";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { availableModelTargets } from "../../../../../foundation/ai/ai-execution";
import type { AiModelSettings } from "../../../../../foundation/ai/schema/model-settings";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import UiBadge from "../../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import { addAiConnectionModels } from "../../connection-settings";
import { deriveModelBadges } from "../../models/capability-presentation";
import AiModelEditor from "../../models/presentation/AiModelEditor.vue";
import AiTargetDeleteCascadeDialog from "../../models/presentation/AiTargetDeleteCascadeDialog.vue";
import { useAiModelEditing } from "../../models/use-ai-model-editing";
import { fetchProviderModels, resolveProviderDescriptor } from "../../providers";

const props = defineProps<{
  connection: AiConnectionSettings;
  allConnections: readonly AiConnectionSettings[];
  providers: readonly ProviderDescriptor[];
  defaults: AiModelSettings["defaults"];
  createRequest?: { purpose: RoutingPurpose } | undefined;
}>();
const { t } = useI18n();
const provider = computed(() => resolveProviderDescriptor(props.providers, props.connection.provider));
const syncing = shallowRef(false);

const {
  selected,
  dirty,
  busy,
  error,
  editingModel,
  pendingDelete,
  defaultPurposes,
  openModel,
  requestClose,
  saveModel,
  removeModel,
  confirmCascadeDelete,
} = useAiModelEditing({
  connection: () => props.connection,
  defaults: () => props.defaults,
});

const editingDefaultPurposes = computed(() =>
  editingModel.value ? defaultPurposes(editingModel.value.id) : [],
);

const dialogOpen = computed({
  get: () => selected.value !== undefined,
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
  const deletingId = pendingDelete.value?.model.id;
  return availableModelTargets({ connections: [...props.allConnections] }).filter(
    ({ target }) => !(target.connectionId === props.connection.id && target.modelId === deletingId),
  );
});

async function syncFromEndpoint() {
  if (syncing.value || busy.value || !provider.value.supportsModelListing) return;
  syncing.value = true;
  try {
    const remote = await fetchProviderModels(props.connection.id);
    const existingIds = new Set(props.connection.models.map((item) => item.model));
    const additions = remote.filter((item) => !existingIds.has(item.id));
    if (!additions.length) {
      toast.info(t("settings.ai.models.syncUpToDate"));
      return;
    }
    const defaultKind = provider.value.supportedModelKinds[0] ?? "chat";
    const defaultTraits = defaultKind === "chat" ? (["tools", "vision"] as const) : ([] as const);
    const addedCount = await addAiConnectionModels(
      props.connection.id,
      additions.slice(0, 20).map((option) => ({
        id: crypto.randomUUID(),
        name: option.displayName ?? option.id,
        model: option.id,
        kind: defaultKind,
        traits: [...defaultTraits],
      })),
    );
    toast.success(t("settings.ai.models.syncedCount", { count: addedCount }));
  } catch (cause) {
    toast.error(getErrorMessage(cause));
  } finally {
    syncing.value = false;
  }
}

watch(
  () => props.createRequest,
  (request) => {
    if (request) openModel();
  },
);
</script>

<template>
  <div class="pb-3.5">
    <div class="flex items-center justify-between gap-3 py-2.5">
      <p class="text-caption font-medium text-fg-secondary">
        {{ t("settings.ai.models.title") }} ·
        {{ t("settings.ai.models.count", { count: connection.models.length }) }}
      </p>
      <div class="flex items-center gap-1.5">
        <UiButton
          v-if="provider.supportsModelListing"
          size="sm"
          variant="ghost"
          :disabled="busy || syncing"
          @click="syncFromEndpoint"
        >
          <RefreshCw class="size-3.5" :class="syncing && 'animate-spin'" />
          {{ t("settings.ai.models.syncModels") }}
        </UiButton>
        <UiButton size="sm" variant="secondary" :disabled="busy" @click="openModel()">
          <Plus class="size-3.5" />{{ t("settings.ai.models.add") }}
        </UiButton>
      </div>
    </div>

    <p v-if="!connection.models.length" class="py-3 text-caption text-fg-secondary">
      {{ t("settings.ai.models.empty") }}
    </p>
    <div
      v-else
      class="divide-y divide-stroke-divider overflow-hidden rounded-control border border-stroke-divider bg-surface-raised"
    >
      <div
        v-for="model in connection.models"
        :key="model.id"
        class="flex min-h-11 items-center gap-3 px-3 py-2"
      >
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-center gap-2">
            <span class="truncate text-label font-medium text-fg-primary">{{ model.name }}</span>
            <span
              v-if="model.model !== model.name"
              class="truncate font-mono text-caption-sm text-fg-tertiary"
            >
              {{ model.model }}
            </span>
          </div>
          <div class="mt-1 flex flex-wrap items-center gap-1">
            <UiBadge
              v-for="badge in deriveModelBadges(model)"
              :key="badge.key"
              size="sm"
              :variant="badge.accent ? 'accent' : 'neutral'"
              :class="!badge.accent && 'border border-stroke-divider bg-surface-panel'"
            >
              {{ t(badge.labelKey) }}
            </UiBadge>
          </div>
        </div>
        <UiIconButton :label="t('common.edit')" size="sm" :disabled="busy" @click="openModel(model.id)">
          <Pencil class="size-3.5" />
        </UiIconButton>
        <UiIconButton
          :label="t('common.delete')"
          size="sm"
          class="hover:text-fg-danger"
          :disabled="busy"
          @click="removeModel(model)"
        >
          <Trash2 class="size-3.5" />
        </UiIconButton>
      </div>
    </div>

    <p v-if="error && selected === undefined" class="py-2 text-caption text-fg-danger" role="alert">
      {{ error }}
    </p>

    <AiModelEditor
      v-if="selected !== undefined"
      :key="selected ?? 'new'"
      v-model:open="dialogOpen"
      :provider="connection.provider"
      :connection-id="connection.id"
      :connection-base-url="connection.baseUrl"
      :connection-name="connection.name"
      :supports-model-listing="provider.supportsModelListing"
      :model="editingModel"
      :allowed-kinds="provider.supportedModelKinds"
      :default-purposes="editingDefaultPurposes"
      :busy="busy"
      :error="error"
      @dirty="dirty = $event"
      @save="saveModel"
    />

    <AiTargetDeleteCascadeDialog
      v-if="pendingDelete"
      v-model:open="cascadeOpen"
      :target-name="pendingDelete.model.name"
      :affected-slots="pendingDelete.affectedSlots"
      :replacement-options="replacementOptions"
      :busy="busy"
      @confirm="confirmCascadeDelete"
    />
  </div>
</template>
