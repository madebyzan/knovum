<script setup lang="ts">
import { Pencil, Plus, RefreshCw, Trash2 } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import {
  compatibleReplacementTargets,
  type ExecutionTargetOption,
  type RoutingSlotKey,
} from "../../../../../foundation/ai/ai-execution";
import { describeModelSpec } from "../../../../../foundation/ai/model-spec";
import type { AiModelSettings } from "../../../../../foundation/ai/schema/model-settings";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ExternalAgentSettings } from "../../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { ModelKind } from "../../../../../shared/contracts/generated/ai/ModelKind";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { ProviderModelOption } from "../../../../../shared/contracts/generated/ai/ProviderModelOption";
import UiBadge from "../../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import { addAiConnectionModels } from "../../connection-settings";
import { catalogModelShape, deriveModelBadges } from "../../models/capability-presentation";
import AiModelEditor from "../../models/presentation/AiModelEditor.vue";
import AiTargetDeleteCascadeDialog from "../../models/presentation/AiTargetDeleteCascadeDialog.vue";
import { useAiModelEditing } from "../../models/use-ai-model-editing";
import { fetchProviderModels, resolveProviderDescriptor } from "../../providers";

const MAX_SYNC_BATCH = 20;

const props = defineProps<{
  connection: AiConnectionSettings;
  allConnections: readonly AiConnectionSettings[];
  desktopAgents?: readonly ExternalAgentSettings[] | undefined;
  providers: readonly ProviderDescriptor[];
  defaults: AiModelSettings["defaults"];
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

const slotReplacementOptions = computed<Partial<Record<RoutingSlotKey, readonly ExecutionTargetOption[]>>>(
  () => {
    const pending = pendingDelete.value;
    if (!pending) return {};
    const result: Partial<Record<RoutingSlotKey, readonly ExecutionTargetOption[]>> = {};
    for (const slot of pending.affectedSlots) {
      result[slot] = compatibleReplacementTargets(
        { connections: [...props.allConnections], desktopAgents: [...(props.desktopAgents ?? [])] },
        [slot],
        {
          excludeModel: { connectionId: props.connection.id, modelId: pending.model.id },
          providers: props.providers,
        },
      );
    }
    return result;
  },
);

function prepareSyncedModels(
  batch: readonly ProviderModelOption[],
  specs: readonly (ModelSpec | undefined)[],
  allowedKinds: readonly ModelKind[],
) {
  const defaultKind = allowedKinds[0] ?? "chat";
  const prepared: AiModelDefinition[] = [];
  let skippedCount = 0;
  for (let index = 0; index < batch.length; index++) {
    const option = batch[index]!;
    const spec = specs[index];
    if (spec?.provenance === "catalog" && !allowedKinds.includes(spec.kind)) {
      skippedCount++;
      continue;
    }
    const catalogShape = catalogModelShape(spec, allowedKinds);
    prepared.push({
      id: crypto.randomUUID(),
      name: option.displayName ?? option.id,
      model: option.id,
      kind: catalogShape?.kind ?? defaultKind,
      traits: catalogShape ? [...new Set(catalogShape.traits)] : [],
    });
  }
  return { prepared, skippedCount };
}

function notifySyncOutcome(counts: { addedCount: number; skippedCount: number; truncatedCount: number }) {
  if (counts.addedCount > 0) {
    toast.success(t("settings.ai.models.syncedCount", { count: counts.addedCount }));
  }
  if (counts.skippedCount > 0) {
    toast.info(t("settings.ai.models.syncSkipped", { count: counts.skippedCount }));
  }
  if (counts.truncatedCount > 0) {
    toast.info(
      t("settings.ai.models.syncTruncated", { count: counts.truncatedCount, limit: MAX_SYNC_BATCH }),
    );
  }
  if (counts.addedCount === 0 && counts.skippedCount === 0 && counts.truncatedCount === 0) {
    toast.info(t("settings.ai.models.syncUpToDate"));
  }
}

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
    const batch = additions.slice(0, MAX_SYNC_BATCH);
    const specs = await Promise.all(
      batch.map((option) => describeModelSpec(props.connection.provider, option.id).catch(() => undefined)),
    );
    const { prepared, skippedCount } = prepareSyncedModels(batch, specs, provider.value.supportedModelKinds);
    const addedCount = prepared.length ? await addAiConnectionModels(props.connection.id, prepared) : 0;
    notifySyncOutcome({
      addedCount,
      skippedCount,
      truncatedCount: Math.max(0, additions.length - MAX_SYNC_BATCH),
    });
  } catch (cause) {
    toast.error(getErrorMessage(cause));
  } finally {
    syncing.value = false;
  }
}
</script>

<template>
  <div>
    <div class="mb-2 flex items-center justify-between gap-3">
      <p class="text-caption font-medium text-fg-secondary">
        {{ t("settings.ai.models.title") }}
      </p>
      <div class="flex items-center gap-1.5">
        <UiButton
          v-if="provider.supportsModelListing"
          size="sm"
          variant="ghost"
          :disabled="busy || syncing"
          data-testid="connection-models-sync"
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

    <div class="overflow-hidden rounded-section-inner border border-stroke-divider bg-surface-raised">
      <p v-if="!connection.models.length" class="px-3.5 py-4 text-caption text-fg-secondary">
        {{ t("settings.ai.models.empty") }}
      </p>
      <div v-else class="divide-y divide-stroke-divider">
        <div
          v-for="model in connection.models"
          :key="model.id"
          class="flex min-h-11 items-center gap-3 px-3.5 py-2.5 transition-colors duration-100 hover:bg-surface-muted/50"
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
    </div>

    <p v-if="error && selected === undefined" class="px-1 pt-2 text-caption text-fg-danger" role="alert">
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
      :slot-replacement-options="slotReplacementOptions"
      :busy="busy"
      @confirm="confirmCascadeDelete"
    />
  </div>
</template>
