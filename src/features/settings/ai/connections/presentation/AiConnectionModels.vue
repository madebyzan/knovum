<script setup lang="ts">
import { Pencil, Plus, RefreshCw, Trash2 } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { compatibleReplacementTargets, type RoutingSlotKey } from "../../../../../foundation/ai/ai-execution";
import type { ExecutionTargetOption } from "../../../../../foundation/ai/ai-target-collection";
import { describeModelSpec } from "../../../../../foundation/ai/model-spec";
import type { AiModelSettings } from "../../../../../foundation/ai/schema/model-settings";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ExternalAgentSettings } from "../../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import { toast } from "../../../../../shared/ui/toast";
import UiBadge from "../../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import { addAiConnectionModels, syncAiConnectionModels } from "../../connection-settings";
import { deriveModelBadges } from "../../models/capability-presentation";
import AiModelEditor from "../../models/presentation/AiModelEditor.vue";
import AiTargetDeleteCascadeDialog from "../../models/presentation/AiTargetDeleteCascadeDialog.vue";
import { useAiModelEditing } from "../../models/use-ai-model-editing";
import { fetchProviderModels, resolveProviderDescriptor } from "../../providers";
import { MAX_SYNC_BATCH, planSyncedModels, selectSyncCandidates } from "../model-sync";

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

function notifySyncOutcome(counts: { syncedCount: number; skippedCount: number; truncatedCount: number }) {
  const details: string[] = [];
  if (counts.skippedCount > 0) {
    details.push(t("settings.ai.models.syncSkipped", { count: counts.skippedCount }));
  }
  if (counts.truncatedCount > 0) {
    details.push(
      t("settings.ai.models.syncTruncated", { count: counts.truncatedCount, limit: MAX_SYNC_BATCH }),
    );
  }
  if (counts.syncedCount > 0) {
    toast.success(
      t("settings.ai.models.syncedCount", { count: counts.syncedCount }),
      details.length > 0 ? { description: details.join("\n") } : undefined,
    );
    return;
  }
  if (details.length > 0) {
    toast.info(details[0]!, details.length > 1 ? { description: details.slice(1).join("\n") } : undefined);
    return;
  }
  toast.info(t("settings.ai.models.syncUpToDate"));
}

async function syncFromEndpoint() {
  if (syncing.value || busy.value || !provider.value.supportsModelListing) return;
  syncing.value = true;
  try {
    const remoteModels = await fetchProviderModels(props.connection.id);
    const { candidates, truncatedCount } = selectSyncCandidates({
      remoteModels,
      existingModels: props.connection.models,
      managed: provider.value.isManaged,
    });
    if (!candidates.length) {
      toast.info(t("settings.ai.models.syncUpToDate"));
      return;
    }
    const specs = await Promise.all(
      candidates.map((option) =>
        describeModelSpec(props.connection.provider, option.id).catch(() => undefined),
      ),
    );
    const plan = planSyncedModels({
      candidates,
      specs,
      existingModels: props.connection.models,
      allowedKinds: provider.value.supportedModelKinds,
      managed: provider.value.isManaged,
      truncatedCount,
    });
    let syncedCount = 0;
    if (plan.updates.length) {
      const outcome = await syncAiConnectionModels(props.connection.id, {
        additions: plan.additions,
        updates: plan.updates,
      });
      syncedCount = outcome.addedCount + outcome.updatedCount;
    } else if (plan.additions.length) {
      syncedCount = await addAiConnectionModels(props.connection.id, plan.additions);
    }
    notifySyncOutcome({
      syncedCount,
      skippedCount: plan.skippedCount,
      truncatedCount: plan.truncatedCount,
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
          <UiIconButton
            :label="t('common.edit')"
            size="sm"
            tooltip
            :disabled="busy"
            @click="openModel(model.id)"
          >
            <Pencil class="size-3.5" />
          </UiIconButton>
          <UiIconButton
            :label="t('common.delete')"
            size="sm"
            tooltip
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
