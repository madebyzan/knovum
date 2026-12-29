<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { PublishDispatchStatus } from "../../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiPublishIcon from "../../../../shared/ui/UiPublishIcon.vue";
import { formatCompactMetric } from "../publish-metrics-format";
import { usePublishCenter } from "../use-publish-center";
import SpacePublishContentGroup from "./SpacePublishContentGroup.vue";
import SpacePublishFilterToolbar from "./SpacePublishFilterToolbar.vue";
import SpacePublishPlatformStatus from "./SpacePublishPlatformStatus.vue";
import SpacePublishRecordInspector from "./SpacePublishRecordInspector.vue";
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

const { t, locale } = useI18n();

const center = usePublishCenter({
  initialSpaceId: () => (props.lockedSpaceId ? props.lockedSpaceId : null),
  lockedToSpace: Boolean(props.lockedSpaceId),
});

const selectedRecordId = ref<string | null>(null);
const selectedRecord = computed(
  () => center.records.value.find((rec) => rec.id === selectedRecordId.value) ?? null,
);
const hasActiveFilters = computed(
  () =>
    center.query.value.trim().length > 0 ||
    center.statusFilter.value !== "all" ||
    center.platformFilter.value !== "all" ||
    (!props.lockedSpaceId && center.scopeSpaceId.value !== null),
);

function resetFilters() {
  center.query.value = "";
  center.statusFilter.value = "all";
  center.platformFilter.value = "all";
  if (!props.lockedSpaceId) center.scopeSpaceId.value = null;
}

watch(
  () => props.lockedSpaceId,
  () => {
    if (props.lockedSpaceId) void center.refreshRecords();
  },
);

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
    class="@container flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-surface-canvas"
  >
    <header class="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider px-3">
      <div class="flex min-w-0 items-center gap-2 text-caption-sm text-fg-tertiary tabular-nums">
        <span class="text-fg-secondary">
          {{ t("spaces.publishing.statuses.published") }}
          <strong class="font-medium text-fg-primary">{{ center.kpi.value.publishedCount }}</strong>
        </span>
        <template v-if="center.kpi.value.pendingCount > 0">
          <span>·</span>
          <span>
            {{ t("spaces.publishing.center.shortStatuses.pending") }}
            <strong class="font-medium text-fg-warning">{{ center.kpi.value.pendingCount }}</strong>
          </span>
        </template>
        <template v-if="center.kpi.value.failedCount > 0">
          <span>·</span>
          <span>
            {{ t("spaces.publishing.statuses.failed") }}
            <strong class="font-medium text-fg-danger">{{ center.kpi.value.failedCount }}</strong>
          </span>
        </template>
        <template v-if="center.kpi.value.totalViews > 0">
          <span>·</span>
          <span>
            {{ t("spaces.publishing.center.metrics.views") }}
            <strong class="font-medium text-fg-primary">
              {{ formatCompactMetric(center.kpi.value.totalViews, locale) }}
            </strong>
          </span>
        </template>
      </div>

      <UiButton size="sm" variant="ghost" :loading="center.syncing.value" @click="void handleSyncAll()">
        <RefreshCw v-if="!center.syncing.value" class="size-3.5" />
        <span>{{ t("spaces.publishing.center.sync.action") }}</span>
      </UiButton>
    </header>

    <SpacePublishFilterToolbar
      v-model:query="center.query.value"
      v-model:status-filter="center.statusFilter.value"
      v-model:platform-filter="center.platformFilter.value"
      v-model:scope-space-id="center.scopeSpaceId.value"
      v-model:view-mode="center.viewMode.value"
      :available-platforms="center.availablePlatforms.value"
      :available-spaces="center.availableSpaces.value"
      :locked-to-space="Boolean(lockedSpaceId)"
    />

    <div v-if="center.syncState.value" class="shrink-0 border-b border-stroke-divider px-3 py-2">
      <SpacePublishSyncBanner :sync-state="center.syncState.value" />
    </div>

    <div class="flex min-h-0 flex-1 overflow-hidden">
      <div
        class="min-h-0 flex-1 overflow-y-auto px-4 py-3.5"
        :class="selectedRecord && 'hidden @min-[720px]:block'"
      >
        <div
          v-if="!center.loading.value && center.filteredRecords.value.length === 0"
          class="flex h-full min-h-48 flex-col items-center justify-center px-4 text-center"
        >
          <UiPublishIcon class="size-5 text-fg-tertiary" />
          <p class="mt-2.5 text-caption font-medium text-fg-primary">
            {{ t("spaces.publishing.history.empty") }}
          </p>
          <p class="mt-1 max-w-xs text-caption-sm text-fg-tertiary">
            {{ t("spaces.publishing.center.emptyHint") }}
          </p>
          <UiButton
            v-if="hasActiveFilters && center.records.value.length > 0"
            size="sm"
            variant="secondary"
            class="mt-3"
            @click="resetFilters"
          >
            {{ t("common.reset") }}
          </UiButton>
        </div>

        <div
          v-else-if="center.viewMode.value === 'grouped'"
          class="mx-auto space-y-3"
          :class="!embedded && 'max-w-4xl'"
        >
          <SpacePublishContentGroup
            v-for="group in center.groupedRecords.value"
            :key="group.key"
            :group="group"
            :live-updates="center.liveUpdates.value"
            :selected-record-id="selectedRecordId"
            :show-space-title="!lockedSpaceId && center.scopeSpaceId.value === null"
            :syncing="center.syncing.value"
            @select="selectedRecordId = $event.id"
            @reveal-node="(spaceId, nodeId) => emit('revealNode', spaceId, nodeId)"
            @repurpose="(spaceId, nodeIds) => emit('repurpose', spaceId, nodeIds)"
            @quick-mark-published="void handleConfirmStatus($event, 'published', $event.externalUrl ?? '')"
            @sync-one="void handleSyncOne($event)"
            @remove="void handleRemove($event)"
          />
        </div>

        <div
          v-else
          class="mx-auto divide-y divide-stroke-divider overflow-hidden rounded-panel border border-stroke-divider bg-surface-raised"
          :class="!embedded && 'max-w-4xl'"
        >
          <SpacePublishPlatformStatus
            v-for="record in center.filteredRecords.value"
            :key="record.id"
            :record="record"
            :live-update="center.liveUpdates.value[record.id]"
            :selected="selectedRecordId === record.id"
            show-title
            :syncing="center.syncing.value"
            @select="selectedRecordId = $event.id"
            @quick-mark-published="void handleConfirmStatus($event, 'published', $event.externalUrl ?? '')"
            @sync-one="void handleSyncOne($event)"
            @remove="void handleRemove($event)"
          />
        </div>
      </div>

      <SpacePublishRecordInspector
        v-if="selectedRecord"
        :record="selectedRecord"
        :syncing="center.syncing.value"
        class="w-full shrink-0 @min-[720px]:w-84 @min-[720px]:border-l @min-[720px]:border-stroke-divider @min-[960px]:w-96"
        @close="selectedRecordId = null"
        @confirm-status="(rec, st, url) => void handleConfirmStatus(rec, st, url)"
        @sync-one="void handleSyncOne($event)"
        @remove="void handleRemove($event)"
        @reveal-node="(spaceId, nodeId) => emit('revealNode', spaceId, nodeId)"
        @repurpose="(spaceId, nodeIds) => emit('repurpose', spaceId, nodeIds)"
      />
    </div>
  </section>
</template>
