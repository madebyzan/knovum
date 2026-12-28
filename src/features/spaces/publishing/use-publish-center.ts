import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import { i18n } from "../../../foundation/i18n/instance";
import type { PublishDeliveryChannel } from "../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { PublishDispatchStatus } from "../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishJobUpdate } from "../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishMetricsSyncUpdate } from "../../../shared/contracts/generated/spaces/PublishMetricsSyncUpdate";
import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import {
  applyPublishJobUpdate,
  createEmptyPublishCompanionSnapshot,
  fetchPublishCompanionSnapshot,
} from "./publish-companion-state";
import { computePublishKpiSummary, groupPublishRecordsByContent } from "./publish-grouping";
import {
  deletePublishRecord,
  listenPublishJobUpdates,
  listenPublishMetricsSyncUpdates,
  listPublishRecords,
  startPublishMetricsSync,
  updatePublishRecordStatus,
} from "./publish-ipc";

export type PublishCenterStatusFilter = "all" | "published" | "scheduled" | "pending" | "failed";
export type PublishCenterViewMode = "grouped" | "timeline";

export interface PublishSpaceOption {
  readonly id: string;
  readonly title: string;
}

const TERMINAL_OR_SCHEDULED = new Set(["published", "scheduled", "failed", "cancelled"]);

function matchesStatusFilter(record: PublishRecord, filter: PublishCenterStatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "pending") return !TERMINAL_OR_SCHEDULED.has(record.status);
  return record.status === filter;
}

function matchesSearchQuery(record: PublishRecord, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const hay = [record.payload.title, record.spaceTitle ?? "", ...record.sources.map((s) => s.sourceTitle)]
    .join(" ")
    .toLowerCase();
  return hay.includes(normalizedQuery);
}

export function usePublishCenter(options: { initialSpaceId?: () => string | null; lockedToSpace?: boolean }) {
  const scopeSpaceId = ref<string | null>(options.initialSpaceId?.() ?? null);
  const statusFilter = ref<PublishCenterStatusFilter>("all");
  const platformFilter = ref<SocialPlatformId | "all">("all");
  const query = ref("");
  const viewMode = ref<PublishCenterViewMode>("grouped");

  const records = ref<PublishRecord[]>([]);
  const loading = ref(false);
  const liveUpdates = ref<Record<string, PublishJobUpdate>>({});
  const syncState = ref<PublishMetricsSyncUpdate | null>(null);
  const companion = ref(createEmptyPublishCompanionSnapshot());

  const syncing = computed(() => syncState.value?.phase === "queued" || syncState.value?.phase === "running");

  const availablePlatforms = computed<SocialPlatformId[]>(() => {
    const seen = new Set<SocialPlatformId>();
    const list: SocialPlatformId[] = [];
    for (const r of records.value) {
      if (!seen.has(r.platformId)) {
        seen.add(r.platformId);
        list.push(r.platformId);
      }
    }
    return list;
  });

  const availableSpaces = computed<PublishSpaceOption[]>(() => {
    const seen = new Map<string, string>();
    for (const r of records.value) {
      if (!seen.has(r.spaceId)) {
        seen.set(r.spaceId, r.spaceTitle || r.spaceId);
      }
    }
    return [...seen.entries()].map(([id, title]) => ({ id, title }));
  });

  const scopedRecords = computed(() => {
    if (options.lockedToSpace || !scopeSpaceId.value) return records.value;
    return records.value.filter((record) => record.spaceId === scopeSpaceId.value);
  });

  const kpi = computed(() => computePublishKpiSummary(scopedRecords.value));

  const filteredRecords = computed(() => {
    const q = query.value.trim().toLowerCase();
    return scopedRecords.value.filter(
      (record) =>
        (platformFilter.value === "all" || record.platformId === platformFilter.value) &&
        matchesStatusFilter(record, statusFilter.value) &&
        matchesSearchQuery(record, q),
    );
  });

  const groupedRecords = computed(() => groupPublishRecordsByContent(filteredRecords.value));

  let disposed = false;
  let unlistenJob: (() => void) | undefined;
  let unlistenMetrics: (() => void) | undefined;

  async function refreshCompanion() {
    const snap = await fetchPublishCompanionSnapshot(companion.value);
    if (!disposed) companion.value = snap;
  }

  async function refreshRecords() {
    loading.value = true;
    try {
      const targetSpace = options.lockedToSpace ? (options.initialSpaceId?.() ?? null) : null;
      const next = await listPublishRecords({
        spaceId: targetSpace,
        nodeId: null,
        platformId: null,
        limit: 200,
      });
      if (!disposed) records.value = next;
    } finally {
      if (!disposed) loading.value = false;
    }
  }

  function preferredSyncChannel(): PublishDeliveryChannel {
    if (companion.value.connected) return "browser_extension";
    if (companion.value.managedChromeAvailable) return "managed_chrome_cdp";
    throw new Error(i18n.global.t("spaces.publishing.delivery.errors.syncChannelUnavailable"));
  }

  async function syncMetrics(recordIds?: readonly string[]) {
    await refreshCompanion();
    const channel = preferredSyncChannel();
    const targetSpace = options.lockedToSpace ? (options.initialSpaceId?.() ?? null) : scopeSpaceId.value;
    const initial = await startPublishMetricsSync({
      spaceId: recordIds && recordIds.length > 0 ? null : targetSpace,
      recordIds: recordIds && recordIds.length > 0 ? [...recordIds] : null,
      deliveryChannel: channel,
    });
    if (!disposed) syncState.value = initial;
    return initial;
  }

  async function markStatus(record: PublishRecord, status: PublishDispatchStatus, externalUrl?: string) {
    const updated = await updatePublishRecordStatus({
      spaceId: record.spaceId,
      recordId: record.id,
      status,
      externalUrl: externalUrl?.trim() ? externalUrl.trim() : null,
      errorMessage: null,
    });
    records.value = records.value.map((item) => (item.id === updated.id ? updated : item));
    return updated;
  }

  async function remove(record: PublishRecord) {
    await deletePublishRecord(record.spaceId, record.id);
    records.value = records.value.filter((item) => item.id !== record.id);
  }

  onMounted(async () => {
    void refreshCompanion();
    void refreshRecords();
    const jobCleanup = await listenPublishJobUpdates((update) => {
      if (disposed) return;
      liveUpdates.value = { ...liveUpdates.value, [update.recordId]: update };
      if (!applyPublishJobUpdate(records.value, update)) void refreshRecords();
    });
    if (disposed) {
      jobCleanup();
      return;
    }
    unlistenJob = jobCleanup;

    const metricsCleanup = await listenPublishMetricsSyncUpdates((update) => {
      if (disposed) return;
      syncState.value = update;
      if (update.phase === "completed") void refreshRecords();
    });
    if (disposed) {
      metricsCleanup();
      return;
    }
    unlistenMetrics = metricsCleanup;
  });

  onBeforeUnmount(() => {
    disposed = true;
    unlistenJob?.();
    unlistenJob = undefined;
    unlistenMetrics?.();
    unlistenMetrics = undefined;
  });

  return {
    scopeSpaceId,
    statusFilter,
    platformFilter,
    query,
    viewMode,
    records,
    filteredRecords,
    groupedRecords,
    availablePlatforms,
    availableSpaces,
    kpi,
    loading,
    liveUpdates,
    syncState,
    syncing,
    companion,
    refreshRecords,
    refreshCompanion,
    syncMetrics,
    markStatus,
    remove,
  };
}
