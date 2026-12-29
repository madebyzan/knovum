import type { PublishMetricsDailyPoint } from "../../../shared/contracts/generated/spaces/PublishMetricsDailyPoint";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { pad2 } from "./publish-metrics-format";

export interface OverviewDailySeries {
  readonly days: readonly string[];
  readonly platforms: readonly {
    readonly platformId: SocialPlatformId;
    readonly values: readonly number[];
    readonly total: number;
  }[];
  readonly activeDayCount: number;
}

export function computeEngagementRate(views: number, engagement: number): number | null {
  if (views <= 0) return null;
  return (engagement / views) * 100;
}

export function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toFixed(1)}%`;
}

function localDayString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function recentDayKeys(dayCount: number, nowMs: number): string[] {
  const today = new Date(nowMs);
  const days: string[] = [];
  for (let offset = dayCount - 1; offset >= 0; offset -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    days.push(localDayString(d));
  }
  return days;
}

function pointMetricValue(pt: PublishMetricsDailyPoint, metric: "views" | "engagement"): number {
  if (metric === "views") return pt.views ?? 0;
  return (pt.likes ?? 0) + (pt.comments ?? 0) + (pt.favorites ?? 0) + (pt.shares ?? 0);
}

export function buildOverviewDailySeries(
  points: readonly PublishMetricsDailyPoint[],
  metric: "views" | "engagement" = "views",
  dayCount = 14,
  nowMs = Date.now(),
): OverviewDailySeries {
  const days = recentDayKeys(dayCount, nowMs);
  const daySet = new Set(days);
  const byPlatform = new Map<SocialPlatformId, Map<string, number>>();
  const activeDays = new Set<string>();

  for (const pt of points) {
    if (!daySet.has(pt.day)) continue;
    const val = pointMetricValue(pt, metric);
    if (val > 0) activeDays.add(pt.day);
    const map = byPlatform.get(pt.platformId) ?? new Map<string, number>();
    map.set(pt.day, (map.get(pt.day) ?? 0) + val);
    byPlatform.set(pt.platformId, map);
  }

  const platforms = [...byPlatform.entries()]
    .map(([platformId, map]) => {
      const values = days.map((d) => map.get(d) ?? 0);
      const total = values.reduce((sum, v) => sum + v, 0);
      return { platformId, values, total };
    })
    .filter((p) => p.total > 0)
    .toSorted((a, b) => b.total - a.total);

  return { days, platforms, activeDayCount: activeDays.size };
}
