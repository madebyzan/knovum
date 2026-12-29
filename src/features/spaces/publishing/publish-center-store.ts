import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";

import { i18n } from "../../../foundation/i18n/instance";
import type { PublishDeliveryChannel } from "../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { PublishDispatchStatus } from "../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishMetricsDailyPoint } from "../../../shared/contracts/generated/spaces/PublishMetricsDailyPoint";
import type { PublishMetricsSyncUpdate } from "../../../shared/contracts/generated/spaces/PublishMetricsSyncUpdate";
import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import {
  applyPublishJobUpdate,
  createEmptyPublishCompanionSnapshot,
  fetchPublishCompanionSnapshot,
} from "./publish-companion-state";
import {
  computePublishKpiSummary,
  groupPublishRecordsByContent,
  type PublishCenterSortKey,
  sortPublishContentGroups,
} from "./publish-grouping";
import {
  deletePublishRecord,
  listenPublishJobUpdates,
  listenPublishMetricsSyncUpdates,
  listPublishMetricsSeries,
  listPublishRecords,
  startPublishMetricsSync,
  updatePublishRecordStatus,
} from "./publish-ipc";

export type PublishCenterStatusFilter = "all" | "published" | "scheduled" | "pending" | "failed" | "drift";

export interface PublishSpaceOption {
  readonly id: string;
  readonly title: string;
}

const AUTO_SYNC_COOLDOWN_MS = 15 * 60 * 1000;
const ALL_SCOPES_KEY = "__all__";
const SYNCABLE_STATUSES = new Set(["published", "scheduled", "ready_to_publish", "partial_filled"]);
const TERMINAL_OR_SCHEDULED = new Set(["published", "scheduled", "failed", "cancelled"]);
const lastSyncedByScope = new Map<string, number>();

function matchesStatusFilter(record: PublishRecord, filter: PublishCenterStatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "drift") return record.hasSourceDrift;
  if (filter === "pending") return !TERMINAL_OR_SCHEDULED.has(record.status);
  return record.status === filter;
}

function matchesSearchQuery(record: PublishRecord, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const hay = [record.payload.title, record.spaceTitle ?? "", ...record.sources.map((s) => s.sourceTitle)];
  return hay.join(" ").toLowerCase().includes(normalizedQuery);
}

function isWithinAutoSyncCooldown(scopeKey: string, now: number): boolean {
  const last = Math.max(lastSyncedByScope.get(ALL_SCOPES_KEY) ?? 0, lastSyncedByScope.get(scopeKey) ?? 0);
  return now - last < AUTO_SYNC_COOLDOWN_MS;
}

export const usePublishCenterStore = defineStore("publishCenter", () => {
  const scopeSpaceId = ref<string | null>(null);
  const statusFilter = ref<PublishCenterStatusFilter>("all");
  const platformFilter = ref<SocialPlatformId | "all">("all");
  const query = ref("");
  const sortBy = ref<PublishCenterSortKey>("latest");
  const records = ref<PublishRecord[]>([]);
  const metricsSeries = ref<PublishMetricsDailyPoint[]>([]);
  const loading = ref(false);
  const syncState = ref<PublishMetricsSyncUpdate | null>(null);
  const companion = ref(createEmptyPublishCompanionSnapshot());

  const syncing = computed(() => syncState.value?.phase === "queued" || syncState.value?.phase === "running");

  const availableSpaces = computed<PublishSpaceOption[]>(() => {
    const seen = new Map<string, string>();
    for (const r of records.value) {
      if (!seen.has(r.spaceId)) seen.set(r.spaceId, r.spaceTitle || r.spaceId);
    }
    return [...seen.entries()].map(([id, title]) => ({ id, title }));
  });

  const scopedRecords = computed(() =>
    scopeSpaceId.value ? records.value.filter((r) => r.spaceId === scopeSpaceId.value) : records.value,
  );
  const scopedSeries = computed(() =>
    scopeSpaceId.value
      ? metricsSeries.value.filter((pt) => pt.spaceId === scopeSpaceId.value)
      : metricsSeries.value,
  );
  const availablePlatforms = computed<SocialPlatformId[]>(() => [
    ...new Set(scopedRecords.value.map((r) => r.platformId)),
  ]);

  watch(availableSpaces, (spaces) => {
    if (scopeSpaceId.value && !spaces.some((s) => s.id === scopeSpaceId.value)) scopeSpaceId.value = null;
  });
  watch(availablePlatforms, (platforms) => {
    if (platformFilter.value !== "all" && !platforms.includes(platformFilter.value))
      platformFilter.value = "all";
  });

  const kpi = computed(() => computePublishKpiSummary(scopedRecords.value));
  const allGroups = computed(() => groupPublishRecordsByContent(scopedRecords.value));
  const driftCount = computed(() => allGroups.value.filter((g) => g.hasSourceDrift).length);

  const filteredRecords = computed(() => {
    const q = query.value.trim().toLowerCase();
    return scopedRecords.value.filter(
      (record) =>
        (platformFilter.value === "all" || record.platformId === platformFilter.value) &&
        matchesStatusFilter(record, statusFilter.value) &&
        matchesSearchQuery(record, q),
    );
  });

  const groupedRecords = computed(() =>
    sortPublishContentGroups(groupPublishRecordsByContent(filteredRecords.value), sortBy.value),
  );

  let activeEpoch = 0;
  const cleanups: Array<() => void> = [];

  async function refreshCompanion(epoch = activeEpoch) {
    const snap = await fetchPublishCompanionSnapshot(companion.value);
    if (epoch === activeEpoch) companion.value = snap;
  }

  async function refreshRecords(epoch = activeEpoch) {
    loading.value = true;
    try {
      const [next, series] = await Promise.all([
        listPublishRecords({ spaceId: null, nodeId: null, platformId: null, limit: 200 }),
        listPublishMetricsSeries({ spaceId: null, days: 30 }).catch(() => []),
      ]);
      if (epoch === activeEpoch) {
        records.value = next;
        metricsSeries.value = series;
      }
    } finally {
      if (epoch === activeEpoch) loading.value = false;
    }
  }

  function preferredSyncChannel(): PublishDeliveryChannel {
    if (companion.value.connected) return "browser_extension";
    if (companion.value.managedChromeAvailable) return "managed_chrome_cdp";
    throw new Error(i18n.global.t("spaces.publishing.delivery.errors.syncChannelUnavailable"));
  }

  async function syncMetrics(recordIds?: readonly string[]) {
    const epoch = activeEpoch;
    await refreshCompanion(epoch);
    const hasIds = Boolean(recordIds?.length);
    const targetSpace = hasIds ? null : scopeSpaceId.value;
    const initial = await startPublishMetricsSync({
      spaceId: targetSpace,
      recordIds: hasIds ? [...recordIds!] : null,
      deliveryChannel: preferredSyncChannel(),
    });
    if (!hasIds) lastSyncedByScope.set(targetSpace ?? ALL_SCOPES_KEY, Date.now());
    if (epoch === activeEpoch && initial.targetCount > 0) syncState.value = initial;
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
    metricsSeries.value = metricsSeries.value.filter((pt) => pt.recordId !== record.id);
  }

  async function maybeAutoSyncMetrics(epoch: number) {
    const targetSpace = scopeSpaceId.value;
    const scopeKey = targetSpace ?? ALL_SCOPES_KEY;
    const now = Date.now();
    const skip =
      epoch !== activeEpoch ||
      syncing.value ||
      !companion.value.connected ||
      isWithinAutoSyncCooldown(scopeKey, now) ||
      !scopedRecords.value.some((r) => SYNCABLE_STATUSES.has(r.status));
    if (skip) return;
    lastSyncedByScope.set(scopeKey, now);
    try {
      const initial = await startPublishMetricsSync({
        spaceId: targetSpace,
        recordIds: null,
        deliveryChannel: "browser_extension",
      });
      if (epoch === activeEpoch && initial.targetCount > 0) syncState.value = initial;
    } catch {
      // Quiet auto-sync never interrupts the user with error popups.
    }
  }

  async function subscribeLiveListeners(epoch: number): Promise<boolean> {
    const fns = await Promise.all([
      listenPublishJobUpdates((update) => {
        if (epoch !== activeEpoch) return;
        const next = applyPublishJobUpdate(records.value, update);
        if (next) records.value = next;
        else void refreshRecords(epoch);
      }),
      listenPublishMetricsSyncUpdates((update) => {
        if (epoch !== activeEpoch) return;
        syncState.value = update;
        if (update.phase === "completed") void refreshRecords(epoch);
      }),
    ]);
    if (epoch !== activeEpoch) {
      for (const fn of fns) fn();
      return false;
    }
    cleanups.push(...fns);
    return true;
  }

  async function activate() {
    deactivate();
    const epoch = activeEpoch;
    const [subscribed] = await Promise.all([
      subscribeLiveListeners(epoch).catch(() => false),
      refreshCompanion(epoch),
      refreshRecords(epoch).catch(() => undefined),
    ]);
    if (subscribed) void maybeAutoSyncMetrics(epoch);
  }

  function deactivate() {
    activeEpoch += 1;
    for (const fn of cleanups.splice(0)) fn();
  }

  return {
    scopeSpaceId,
    statusFilter,
    platformFilter,
    query,
    sortBy,
    records,
    scopedRecords,
    scopedSeries,
    groupedRecords,
    availablePlatforms,
    availableSpaces,
    kpi,
    driftCount,
    loading,
    syncState,
    syncing,
    companion,
    activate,
    deactivate,
    syncMetrics,
    markStatus,
    remove,
  };
});
