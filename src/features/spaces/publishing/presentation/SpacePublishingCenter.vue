<script setup lang="ts">
import { RefreshCw, Send } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { PublishDispatchStatus } from "../../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiSearchInput from "../../../../shared/ui/UiSearchInput.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import { useSpaceStore } from "../../session/space-store";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import {
  usePublishCenter,
  type PublishCenterStatusFilter,
  type PublishCenterViewMode,
} from "../use-publish-center";
import SpacePublishContentGroup from "./SpacePublishContentGroup.vue";
import SpacePublishDiagnosticsDialog from "./SpacePublishDiagnosticsDialog.vue";
import SpacePublishMarkStatusDialog from "./SpacePublishMarkStatusDialog.vue";
import SpacePublishMetricsOverview from "./SpacePublishMetricsOverview.vue";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";
import SpacePublishPlatformStatus from "./SpacePublishPlatformStatus.vue";
import SpacePublishSyncBanner from "./SpacePublishSyncBanner.vue";

const props = withDefaults(
  defineProps<{
    lockedSpaceId?: string | null;
    embedded?: boolean;
  }>(),
  {
    lockedSpaceId: null,
    embedded: false,
  },
);

const emit = defineEmits<{
  revealNode: [spaceId: string, nodeId: string];
  repurpose: [spaceId: string, nodeIds: string[]];
}>();

const store = useSpaceStore();
const { t } = useI18n();

const center = usePublishCenter({
  initialSpaceId: () => (props.lockedSpaceId ? props.lockedSpaceId : null),
  lockedToSpace: Boolean(props.lockedSpaceId),
});

const diagnosticsRecord = ref<PublishRecord | null>(null);
const diagnosticsOpen = ref(false);
const markRecord = ref<PublishRecord | null>(null);
const markOpen = ref(false);

const spaceScopeMode = computed<"all" | "current">({
  get: () => (center.scopeSpaceId.value ? "current" : "all"),
  set: (mode) => {
    center.scopeSpaceId.value = mode === "current" ? (store.activeSpaceId ?? null) : null;
    void center.refreshRecords();
  },
});

watch(
  () => props.lockedSpaceId,
  () => {
    if (props.lockedSpaceId) void center.refreshRecords();
  },
);

const statusOptions = computed<Array<{ value: PublishCenterStatusFilter; label: string }>>(() => [
  { value: "all", label: t("spaces.publishing.center.filters.all") },
  { value: "published", label: t("spaces.publishing.statuses.published") },
  { value: "scheduled", label: t("spaces.publishing.statuses.scheduled") },
  { value: "pending", label: t("spaces.publishing.center.filters.pending") },
  { value: "failed", label: t("spaces.publishing.statuses.failed") },
]);

const viewModeOptions = computed<Array<{ value: PublishCenterViewMode; label: string }>>(() => [
  { value: "grouped", label: t("spaces.publishing.center.views.byContent") },
  { value: "timeline", label: t("spaces.publishing.center.views.timeline") },
]);

async function handleSyncAll() {
  try {
    const res = await center.syncMetrics();
    if (res.targetCount === 0) {
      toast.info(t("spaces.publishing.center.sync.nothingToSync"));
      return;
    }
    toast.success(t("spaces.publishing.center.sync.started", { count: res.targetCount }));
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}

async function handleSyncOne(record: PublishRecord) {
  try {
    await center.syncMetrics([record.id]);
    toast.success(t("spaces.publishing.center.sync.started", { count: 1 }));
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}

function openDiagnostics(record: PublishRecord) {
  diagnosticsRecord.value = record;
  diagnosticsOpen.value = true;
}

function openMarkDialog(record: PublishRecord) {
  markRecord.value = record;
  markOpen.value = true;
}

async function handleConfirmStatus(
  record: PublishRecord,
  status: PublishDispatchStatus,
  externalUrl: string,
) {
  try {
    await center.markStatus(record, status, externalUrl);
    toast.success(t("spaces.publishing.center.statusUpdated"));
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}

async function handleRemove(record: PublishRecord) {
  try {
    await center.remove(record);
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}
</script>

<template>
  <section data-testid="space-publishing-center" class="min-h-0 flex-1 overflow-y-auto bg-surface-canvas">
    <div class="mx-auto max-w-5xl space-y-5" :class="embedded ? 'px-6 py-6' : 'px-10 pt-9 pb-20'">
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0">
          <h1 class="text-title font-semibold tracking-title text-fg-primary">
            {{ t("spaces.publishing.center.title") }}
          </h1>
          <p class="mt-1 text-body text-fg-secondary">
            {{ t("spaces.publishing.center.description") }}
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <UiSegmentedControl
            v-if="!lockedSpaceId && store.activeSpaceId"
            v-model="spaceScopeMode"
            size="sm"
            :options="[
              { value: 'all', label: t('spaces.publishing.center.scope.allSpaces') },
              { value: 'current', label: t('spaces.publishing.center.scope.currentSpace') },
            ]"
          />
          <UiButton size="sm" variant="primary" :loading="center.syncing.value" @click="void handleSyncAll()">
            <RefreshCw v-if="!center.syncing.value" class="size-3.5" />
            <span>{{ t("spaces.publishing.center.sync.action") }}</span>
          </UiButton>
        </div>
      </header>

      <SpacePublishSyncBanner v-if="center.syncState.value" :sync-state="center.syncState.value" />

      <SpacePublishMetricsOverview :kpi="center.kpi.value" />

      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          <UiSegmentedControl v-model="center.statusFilter.value" size="sm" :options="statusOptions" />

          <div v-if="center.availablePlatforms.value.length > 1" class="flex flex-wrap items-center gap-1">
            <button
              type="button"
              class="h-7 rounded-md px-2 text-caption-sm transition-colors"
              :class="
                center.platformFilter.value === 'all'
                  ? 'bg-surface-control font-medium text-fg-primary'
                  : 'text-fg-secondary hover:bg-surface-control-hover'
              "
              @click="center.platformFilter.value = 'all'"
            >
              {{ t("spaces.publishing.center.filters.allPlatforms") }}
            </button>
            <button
              v-for="pid in center.availablePlatforms.value"
              :key="pid"
              type="button"
              class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-caption-sm transition-colors"
              :class="
                center.platformFilter.value === pid
                  ? 'bg-surface-control font-medium text-fg-primary'
                  : 'text-fg-secondary hover:bg-surface-control-hover'
              "
              @click="center.platformFilter.value = pid"
            >
              <SpacePublishPlatformMark :platform-id="pid" class="size-3.5" />
              <span>{{ t(PUBLISH_PLATFORM_LABEL_KEYS[pid]) }}</span>
            </button>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <UiSearchInput
            v-model="center.query.value"
            size="sm"
            class="w-48"
            :label="t('spaces.publishing.center.searchPlaceholder')"
            :placeholder="t('spaces.publishing.center.searchPlaceholder')"
          />
          <UiSegmentedControl v-model="center.viewMode.value" size="sm" :options="viewModeOptions" />
        </div>
      </div>

      <div
        v-if="!center.loading.value && center.filteredRecords.value.length === 0"
        class="rounded-panel border border-stroke-default bg-surface-raised px-6 py-12 text-center"
      >
        <Send class="mx-auto size-6 text-fg-tertiary" :stroke-width="1.5" />
        <p class="mt-3 text-body font-medium text-fg-primary">
          {{ t("spaces.publishing.history.empty") }}
        </p>
        <p class="mt-1 text-caption text-fg-secondary">
          {{ t("spaces.publishing.center.emptyHint") }}
        </p>
      </div>

      <div v-else-if="center.viewMode.value === 'grouped'" class="space-y-3">
        <SpacePublishContentGroup
          v-for="group in center.groupedRecords.value"
          :key="group.key"
          :group="group"
          :live-updates="center.liveUpdates.value"
          :show-space-title="!lockedSpaceId && spaceScopeMode === 'all'"
          :syncing="center.syncing.value"
          @reveal-node="(spaceId, nodeId) => emit('revealNode', spaceId, nodeId)"
          @repurpose="(spaceId, nodeIds) => emit('repurpose', spaceId, nodeIds)"
          @open-mark-dialog="openMarkDialog"
          @open-diagnostics="openDiagnostics"
          @sync-one="void handleSyncOne($event)"
          @remove="void handleRemove($event)"
        />
      </div>

      <div
        v-else
        class="divide-y divide-stroke-divider overflow-hidden rounded-panel border border-stroke-default bg-surface-raised"
      >
        <SpacePublishPlatformStatus
          v-for="record in center.filteredRecords.value"
          :key="record.id"
          :record="record"
          :live-update="center.liveUpdates.value[record.id]"
          show-title
          :syncing="center.syncing.value"
          @open-mark-dialog="openMarkDialog"
          @open-diagnostics="openDiagnostics"
          @sync-one="void handleSyncOne($event)"
          @remove="void handleRemove($event)"
          @reveal-node="(spaceId, nodeId) => emit('revealNode', spaceId, nodeId)"
        />
      </div>
    </div>

    <SpacePublishDiagnosticsDialog v-model:open="diagnosticsOpen" :record="diagnosticsRecord" />
    <SpacePublishMarkStatusDialog
      v-model:open="markOpen"
      :record="markRecord"
      @confirm="(rec, st, url) => void handleConfirmStatus(rec, st, url)"
    />
  </section>
</template>
