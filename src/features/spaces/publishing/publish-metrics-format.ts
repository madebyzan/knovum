import type { PublishMetricsSnapshot } from "../../../shared/contracts/generated/spaces/PublishMetricsSnapshot";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatCompactMetric(value: number | null | undefined, locale = "zh-CN"): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const isZh = locale.toLowerCase().startsWith("zh");
  if (isZh) {
    if (abs >= 100_000_000) return `${(value / 100_000_000).toFixed(1).replace(/\.0$/u, "")}亿`;
    if (abs >= 10_000) return `${(value / 10_000).toFixed(1).replace(/\.0$/u, "")}万`;
    return value.toLocaleString(locale);
  }
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/u, "")}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/u, "")}K`;
  return value.toLocaleString(locale);
}

export function formatMetricDelta(delta: number | null | undefined, locale = "zh-CN"): string | null {
  if (delta === null || delta === undefined || delta <= 0) return null;
  return `+${formatCompactMetric(delta, locale)}`;
}

export function sumEngagement(metrics: PublishMetricsSnapshot | null | undefined): number {
  if (!metrics) return 0;
  return (metrics.likes ?? 0) + (metrics.comments ?? 0) + (metrics.favorites ?? 0) + (metrics.shares ?? 0);
}

export function formatShortDateTime(ms: number | null | undefined): string {
  if (!ms) return "";
  const d = new Date(ms);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
