import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import type { PublishRecordSource } from "../../../shared/contracts/generated/spaces/PublishRecordSource";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { sumEngagement } from "./publish-metrics-format";

export interface PublishContentGroup {
  readonly key: string;
  readonly primaryNodeId: string | null;
  readonly title: string;
  readonly spaceId: string;
  readonly spaceTitle: string | null;
  readonly sources: readonly PublishRecordSource[];
  readonly records: readonly PublishRecord[];
  readonly latestRecords: readonly PublishRecord[];
  readonly earlierRecords: readonly PublishRecord[];
  readonly platformCount: number;
  readonly hasSourceDrift: boolean;
  readonly totalViews: number;
  readonly viewsDelta: number;
  readonly totalEngagement: number;
  readonly latestActivityAt: number;
}

export interface PublishKpiSummary {
  readonly publishedCount: number;
  readonly scheduledCount: number;
  readonly pendingCount: number;
  readonly failedCount: number;
  readonly totalViews: number;
  readonly viewsDelta: number;
  readonly totalEngagement: number;
  readonly totalLikes: number;
  readonly totalComments: number;
  readonly totalFavorites: number;
  readonly totalShares: number;
  readonly nextScheduledAt: number | null;
}

interface MutableKpi {
  publishedCount: number;
  scheduledCount: number;
  pendingCount: number;
  failedCount: number;
  totalViews: number;
  viewsDelta: number;
  totalLikes: number;
  totalComments: number;
  totalFavorites: number;
  totalShares: number;
  nextScheduledAt: number | null;
}

function accumulateStatus(acc: MutableKpi, record: PublishRecord, now: number): void {
  if (record.status === "published") {
    acc.publishedCount++;
    return;
  }
  if (record.status === "scheduled") {
    acc.scheduledCount++;
    if (record.scheduledAt && record.scheduledAt >= now) {
      acc.nextScheduledAt =
        acc.nextScheduledAt === null ? record.scheduledAt : Math.min(acc.nextScheduledAt, record.scheduledAt);
    }
    return;
  }
  if (record.status === "failed") acc.failedCount++;
  else if (record.status !== "cancelled") acc.pendingCount++;
}

function accumulateMetrics(acc: MutableKpi, record: PublishRecord): void {
  const m = record.latestMetrics;
  if (!m) return;
  acc.totalViews += m.views ?? 0;
  if (m.viewsDelta && m.viewsDelta > 0) acc.viewsDelta += m.viewsDelta;
  acc.totalLikes += m.likes ?? 0;
  acc.totalComments += m.comments ?? 0;
  acc.totalFavorites += m.favorites ?? 0;
  acc.totalShares += m.shares ?? 0;
}

export function computePublishKpiSummary(records: readonly PublishRecord[]): PublishKpiSummary {
  const acc: MutableKpi = {
    publishedCount: 0,
    scheduledCount: 0,
    pendingCount: 0,
    failedCount: 0,
    totalViews: 0,
    viewsDelta: 0,
    totalLikes: 0,
    totalComments: 0,
    totalFavorites: 0,
    totalShares: 0,
    nextScheduledAt: null,
  };
  const now = Date.now();
  for (const record of records) {
    accumulateStatus(acc, record, now);
    accumulateMetrics(acc, record);
  }
  return {
    ...acc,
    totalEngagement: acc.totalLikes + acc.totalComments + acc.totalFavorites + acc.totalShares,
  };
}

interface MutableGroup {
  key: string;
  primaryNodeId: string | null;
  title: string;
  spaceId: string;
  spaceTitle: string | null;
  sources: PublishRecordSource[];
  records: PublishRecord[];
  hasSourceDrift: boolean;
  totalViews: number;
  viewsDelta: number;
  totalEngagement: number;
  latestActivityAt: number;
}

function positiveDelta(record: PublishRecord): number {
  const delta = record.latestMetrics?.viewsDelta ?? 0;
  return delta > 0 ? delta : 0;
}

function resolveGroupTitle(record: PublishRecord, primarySource: PublishRecordSource | null): string {
  return primarySource?.sourceTitle || record.payload.title || record.payload.plainText.slice(0, 80);
}

function createGroup(
  key: string,
  record: PublishRecord,
  primarySource: PublishRecordSource | null,
): MutableGroup {
  return {
    key,
    primaryNodeId: primarySource?.nodeId ?? null,
    title: resolveGroupTitle(record, primarySource),
    spaceId: record.spaceId,
    spaceTitle: record.spaceTitle,
    sources: [...record.sources],
    records: [record],
    hasSourceDrift: false,
    totalViews: record.latestMetrics?.views ?? 0,
    viewsDelta: positiveDelta(record),
    totalEngagement: sumEngagement(record.latestMetrics),
    latestActivityAt: record.updatedAt,
  };
}

function appendToGroup(group: MutableGroup, record: PublishRecord): void {
  group.records.push(record);
  group.totalViews += record.latestMetrics?.views ?? 0;
  group.viewsDelta += positiveDelta(record);
  group.totalEngagement += sumEngagement(record.latestMetrics);
  group.latestActivityAt = Math.max(group.latestActivityAt, record.updatedAt);
}

function finalizeGroup(group: MutableGroup): PublishContentGroup {
  const sorted = [...group.records].toSorted((a, b) => b.updatedAt - a.updatedAt);
  const seenPlatforms = new Set<SocialPlatformId>();
  const latestRecords: PublishRecord[] = [];
  const earlierRecords: PublishRecord[] = [];
  for (const record of sorted) {
    if (!seenPlatforms.has(record.platformId)) {
      seenPlatforms.add(record.platformId);
      latestRecords.push(record);
    } else {
      earlierRecords.push(record);
    }
  }
  return {
    ...group,
    records: sorted,
    latestRecords,
    earlierRecords,
    platformCount: seenPlatforms.size,
    hasSourceDrift: latestRecords.some((record) => record.hasSourceDrift),
  };
}

export function groupPublishRecordsByContent(records: readonly PublishRecord[]): PublishContentGroup[] {
  const map = new Map<string, MutableGroup>();
  for (const record of records) {
    const primarySource = record.sources[0] ?? null;
    const key = primarySource ? `node:${record.spaceId}:${primarySource.nodeId}` : `rec:${record.id}`;
    const existing = map.get(key);
    if (existing) appendToGroup(existing, record);
    else map.set(key, createGroup(key, record, primarySource));
  }
  return [...map.values()].map(finalizeGroup).toSorted((a, b) => b.latestActivityAt - a.latestActivityAt);
}
