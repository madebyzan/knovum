<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { PublishDispatchStatus } from "../../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import PublishIcon from "../../../../shared/ui/icons/PublishIcon.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiScrollArea from "../../../../shared/ui/UiScrollArea.vue";
import { usePublishCenterStore } from "../publish-center-store";
import type { PublishContentGroup } from "../publish-grouping";
import SpacePublishFilterBar from "./SpacePublishFilterBar.vue";
import SpacePublishMetricsOverview from "./SpacePublishMetricsOverview.vue";
import SpacePublishRecordInspector from "./SpacePublishRecordInspector.vue";
import SpacePublishSyncBanner from "./SpacePublishSyncBanner.vue";
import SpacePublishWorkStream from "./SpacePublishWorkStream.vue";

const emit = defineEmits<{
  revealNode: [spaceId: string, nodeId: string];
  repurpose: [spaceId: string, nodeIds: string[], title?: string];
}>();

const { t } = useI18n();
const center = usePublishCenterStore();
const {
  query,
  statusFilter,
  platformFilter,
  scopeSpaceId,
  records,
  scopedRecords,
  scopedSeries,
  groupedRecords,
  kpi,
  loading,
  syncState,
  syncing,
  companion,
} = storeToRefs(center);

const activeGroupKey = ref<string | null>(null);
const selectedRecordId = ref<string | null>(null);
const inspectorDismissed = ref(false);
const dismissedSyncId = ref<string | null>(null);

onMounted(() => void center.activate());
onBeforeUnmount(() => center.deactivate());

watch(
  groupedRecords,
  (groups) => {
    if (groups.length === 0) {
      activeGroupKey.value = null;
      selectedRecordId.value = null;
      return;
    }
    if (inspectorDismissed.value) return;
    const currentGroup = groups.find((g) => g.key === activeGroupKey.value) ?? groups[0]!;
    activeGroupKey.value = currentGroup.key;
    if (!currentGroup.records.some((r) => r.id === selectedRecordId.value)) {
      selectedRecordId.value = currentGroup.latestRecords[0]?.id ?? currentGroup.records[0]?.id ?? null;
    }
  },
  { immediate: true },
);

watch(
  () => syncState.value?.syncId,
  () => {
    dismissedSyncId.value = null;
  },
);

const activeGroup = computed(() => groupedRecords.value.find((g) => g.key === activeGroupKey.value) ?? null);
const selectedRecord = computed(() =>
  inspectorDismissed.value ? null : (records.value.find((rec) => rec.id === selectedRecordId.value) ?? null),
);
const visibleSyncState = computed(() => {
  const state = syncState.value;
  return state && dismissedSyncId.value !== state.syncId ? state : null;
});
const hasActiveFilters = computed(
  () =>
    query.value.trim().length > 0 ||
    statusFilter.value !== "all" ||
    platformFilter.value !== "all" ||
    scopeSpaceId.value !== null,
);

const connectionState = computed(() => {
  if (companion.value.connected) {
    return {
      label: t("spaces.publishing.center.connection.extensionOnline"),
      dotClass: "bg-fg-success",
    };
  }
  if (companion.value.managedChromeAvailable) {
    return {
      label: t("spaces.publishing.center.connection.managedReady"),
      dotClass: "bg-fg-success",
    };
  }
  return {
    label: t("spaces.publishing.center.connection.offline"),
    dotClass: "bg-fg-tertiary/60",
  };
});

function selectGroup(group: PublishContentGroup) {
  inspectorDismissed.value = false;
  activeGroupKey.value = group.key;
  selectedRecordId.value = group.latestRecords[0]?.id ?? group.records[0]?.id ?? null;
}

function selectGroupRecord(group: PublishContentGroup, record: PublishRecord) {
  inspectorDismissed.value = false;
  activeGroupKey.value = group.key;
  selectedRecordId.value = record.id;
}

function closeInspector() {
  inspectorDismissed.value = true;
  activeGroupKey.value = null;
  selectedRecordId.value = null;
}

function resetFilters() {
  query.value = "";
  statusFilter.value = "all";
  platformFilter.value = "all";
  scopeSpaceId.value = null;
}

async function handleSync(recordIds?: readonly string[]) {
  try {
    const res = await center.syncMetrics(recordIds);
    if (res.targetCount === 0) {
      toast.info(t("spaces.publishing.center.sync.nothingToSync"));
      return;
    }
    toast.success(t("spaces.publishing.center.sync.started", { count: res.targetCount }));
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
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
    if (selectedRecordId.value === record.id) selectedRecordId.value = null;
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}
</script>

<template>
  <section
    data-testid="space-publishing-center"
    class="@container flex h-full min-h-0 w-full flex-1 overflow-hidden bg-surface-canvas"
  >
    <UiScrollArea class="min-h-0 min-w-0 flex-1">
      <div class="@container flex min-h-full w-full flex-col">
        <div
          v-if="visibleSyncState"
          class="shrink-0 border-b border-stroke-divider bg-surface-panel px-5 py-2"
        >
          <SpacePublishSyncBanner
            :sync-state="visibleSyncState"
            @dismiss="dismissedSyncId = visibleSyncState.syncId"
          />
        </div>

        <div
          v-if="!loading && scopedRecords.length === 0"
          class="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center"
        >
          <div class="grid size-11 place-items-center rounded-panel bg-surface-muted text-fg-tertiary">
            <PublishIcon class="size-5" :stroke-width="1.5" />
          </div>
          <p class="mt-3.5 text-label font-medium text-fg-primary">
            {{ t("spaces.publishing.history.empty") }}
          </p>
          <p class="mt-1 max-w-sm text-caption text-fg-tertiary">
            {{ t("spaces.publishing.center.emptyHint") }}
          </p>
        </div>

        <template v-else>
          <SpacePublishMetricsOverview
            :platform-filter="platformFilter"
            :series-points="scopedSeries"
            :kpi="kpi"
            :connection-label="connectionState.label"
            :connection-dot-class="connectionState.dotClass"
          />

          <SpacePublishFilterBar />

          <div
            v-if="!loading && groupedRecords.length === 0 && hasActiveFilters"
            class="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center"
          >
            <p class="text-label font-medium text-fg-primary">
              {{ t("spaces.publishing.history.empty") }}
            </p>
            <UiButton size="sm" variant="secondary" class="mt-3" @click="resetFilters">
              {{ t("common.reset") }}
            </UiButton>
          </div>

          <SpacePublishWorkStream
            v-else
            :groups="groupedRecords"
            :active-group-key="activeGroup?.key ?? null"
            :selected-record-id="selectedRecordId"
            @select-group="selectGroup"
            @select-record="selectGroupRecord"
          />
        </template>
      </div>
    </UiScrollArea>

    <SpacePublishRecordInspector
      v-if="selectedRecord"
      :record="selectedRecord"
      :syncing="syncing"
      class="w-[348px] shrink-0 @min-[1180px]:w-[380px]"
      @close="closeInspector"
      @confirm-status="(rec, st, url) => void handleConfirmStatus(rec, st, url)"
      @sync-one="void handleSync([$event.id])"
      @remove="void handleRemove($event)"
      @reveal-node="(spaceId, nodeId) => emit('revealNode', spaceId, nodeId)"
      @repurpose="(spaceId, nodeIds) => emit('repurpose', spaceId, nodeIds, activeGroup?.title)"
    />
  </section>
</template>
