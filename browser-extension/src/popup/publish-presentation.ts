import type { AdapterPlatformId } from "../publishing/composer/adapter-contract";
import type { PublishRecordStatus, PublishRecordSummary } from "../publishing/gateway-api";

export type PublishRecordFilter = "all" | "published" | "scheduled" | "draft";

const COMPACT_NUMBER = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const SHORT_TIMESTAMP = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const RELATIVE_TIME = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "narrow" });

const PLATFORM_LABELS: Readonly<Record<AdapterPlatformId, string>> = {
  wechat_official: "WeChat",
  xiaohongshu: "RedNote",
  zhihu: "Zhihu",
  juejin: "Juejin",
  csdn: "CSDN",
  bilibili: "Bilibili",
  douyin: "Douyin",
  wechat_channels: "Channels",
  x: "X",
  linkedin: "LinkedIn",
  reddit: "Reddit",
  youtube: "YouTube",
  instagram: "Instagram",
};

const STATUS_LABELS: Readonly<Record<PublishRecordStatus, string>> = {
  draft: "Draft",
  queued: "Queued",
  preflight: "Preflight",
  opening_browser: "Opening",
  waiting_login: "Waiting login",
  uploading_assets: "Uploading",
  filling_content: "Filling",
  awaiting_upload: "Uploading",
  verifying: "Verifying",
  ready_to_publish: "Draft ready",
  partial_filled: "Needs review",
  scheduled: "Scheduled",
  published: "Published",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const formatPlatformLabel = (id: AdapterPlatformId): string => PLATFORM_LABELS[id] ?? id;
export const formatStatusLabel = (status: PublishRecordStatus): string => STATUS_LABELS[status] ?? status;

export function statusDotClass(status: PublishRecordStatus): string {
  if (status === "published") return "bg-emerald-500";
  if (status === "scheduled") return "bg-blue-500";
  if (status === "failed") return "bg-red-500";
  if (status === "ready_to_publish" || status === "partial_filled") return "bg-amber-500";
  return "bg-zinc-400";
}

export function isSafeHttpUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const { protocol } = new URL(url.trim());
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export function formatCompactCount(value: number): string {
  return COMPACT_NUMBER.format(Math.max(0, value));
}

export function formatEngagementRate(views: number, engagement: number): string {
  return views > 0 && engagement > 0 ? `${((engagement / views) * 100).toFixed(1)}%` : "0.0%";
}

export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const sec = Math.max(0, Math.floor((nowMs - timestampMs) / 1_000));
  if (sec < 45) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return RELATIVE_TIME.format(-min, "minute");
  const hr = Math.floor(min / 60);
  if (hr < 24) return RELATIVE_TIME.format(-hr, "hour");
  return RELATIVE_TIME.format(-Math.floor(hr / 24), "day");
}

export function formatShortTimestamp(timestampMs: number): string {
  return SHORT_TIMESTAMP.format(timestampMs);
}

export function filterPublishRecords(
  records: readonly PublishRecordSummary[],
  watchedRecordIds: ReadonlySet<string>,
  filter: PublishRecordFilter,
): PublishRecordSummary[] {
  return records.filter((record) => {
    if (watchedRecordIds.has(record.recordId)) return false;
    if (filter === "all") return true;
    if (filter === "published") return record.status === "published";
    if (filter === "scheduled") return record.status === "scheduled";
    return (
      record.status === "draft" || record.status === "ready_to_publish" || record.status === "partial_filled"
    );
  });
}
