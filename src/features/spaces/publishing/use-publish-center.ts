import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import type { PublishCompanionSnapshot } from "../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishDeliveryChannel } from "../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { PublishDispatchStatus } from "../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishJobUpdate } from "../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishMetricsSyncUpdate } from "../../../shared/contracts/generated/spaces/PublishMetricsSyncUpdate";
import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { computePublishKpiSummary, groupPublishRecordsByContent } from "./publish-grouping";
import {
  deletePublishRecord,
  getPublishCompanionStatus,
  listenPublishJobUpdates,
  listenPublishMetricsSyncUpdates,
  listPublishRecords,
  startPublishMetricsSync,
  updatePublishRecordStatus,
} from "./publish-ipc";

export type PublishCenterStatusFilter = "all" | "published" | "scheduled" | "pending" | "failed";
export type PublishCenterViewMode = "grouped" | "timeline";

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
  const companion = ref<PublishCompanionSnapshot>({
    connected: false,
    lastHeartbeatAt: null,
    activeClientName: null,
    extensionVersion: null,
    pendingJobCount: 0,
    managedChromeAvailable: false,
    managedChromePath: null,
  });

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

  const kpi = computed(() => computePublishKpiSummary(records.value));

  const filteredRecords = computed(() => {
    const q = query.value.trim().toLowerCase();
    return records.value.filter(
      (record) =>
        (platformFilter.value === "all" || record.platformId === platformFilter.value) &&
        matchesStatusFilter(record, statusFilter.value) &&
        matchesSearchQuery(record, q),
    );
  });

  const groupedRecords = computed(() => groupPublishRecordsByContent(filteredRecords.value));

  let unlistenJob: (() => void) | undefined;
  let unlistenMetrics: (() => void) | undefined;

  async function refreshCompanion() {
    try {
      companion.value = await getPublishCompanionStatus();
    } catch {
      // Keep last known snapshot.
    }
  }

  async function refreshRecords() {
    loading.value = true;
    try {
      const targetSpace = options.lockedToSpace ? (options.initialSpaceId?.() ?? null) : scopeSpaceId.value;
      records.value = await listPublishRecords({
        spaceId: targetSpace,
        nodeId: null,
        platformId: null,
        limit: 200,
      });
    } finally {
      loading.value = false;
    }
  }

  function preferredSyncChannel(): PublishDeliveryChannel {
    if (companion.value.connected) return "browser_extension";
    if (companion.value.managedChromeAvailable) return "managed_chrome_cdp";
    throw new Error(
      "Connect the Knovum Publish Companion extension or install Chrome/Edge to sync creator studio metrics.",
    );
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
    syncState.value = initial;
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
    unlistenJob = await listenPublishJobUpdates((update) => {
      liveUpdates.value = { ...liveUpdates.value, [update.recordId]: update };
      const existing = records.value.find((r) => r.id === update.recordId);
      if (existing) {
        existing.status = update.status;
        existing.failureCategory = update.failureCategory;
        existing.diagnostics = update.diagnostics;
        existing.screenshotPath = update.screenshotPath ?? existing.screenshotPath;
        existing.externalUrl = update.externalUrl ?? existing.externalUrl;
        existing.errorMessage = update.errorMessage;
        existing.updatedAt = update.updatedAt;
      } else {
        void refreshRecords();
      }
    });
    unlistenMetrics = await listenPublishMetricsSyncUpdates((update) => {
      syncState.value = update;
      if (update.phase === "completed") {
        void refreshRecords();
      }
    });
  });

  onBeforeUnmount(() => {
    unlistenJob?.();
    unlistenMetrics?.();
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
