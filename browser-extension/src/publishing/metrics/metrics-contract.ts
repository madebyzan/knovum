import type { BrowserDriver } from "../drivers/driver-contract";

export interface MetricsSyncTarget {
  readonly recordId: string;
  readonly spaceId: string;
  readonly platformId: string;
  readonly title: string;
  readonly externalUrl: string | null;
  readonly status: string;
  readonly createdAt: number;
  readonly scheduledAt: number | null;
}

export interface QueuedMetricsSyncJob {
  readonly kind: "metrics_sync";
  readonly syncId: string;
  readonly targets: readonly MetricsSyncTarget[];
  readonly createdAt: number;
}

export interface CollectedRecordMetrics {
  readonly recordId: string;
  readonly externalUrl: string | null;
  readonly publishedAt: number | null;
  readonly views: number | null;
  readonly likes: number | null;
  readonly comments: number | null;
  readonly favorites: number | null;
  readonly shares: number | null;
  readonly extra: Record<string, unknown>;
}

export type MetricsPlatformStatus = "synced" | "not_logged_in" | "unsupported" | "no_matches" | "failed";

export interface MetricsPlatformOutcome {
  readonly platformId: string;
  readonly status: MetricsPlatformStatus;
  readonly matchedCount: number;
  readonly backfilledUrls: number;
  readonly message: string | null;
}

export interface MetricsSyncReport {
  readonly phase: "queued" | "running" | "completed" | "failed";
  readonly stepMessage: string | null;
  readonly items: readonly CollectedRecordMetrics[];
  readonly platformOutcomes: readonly MetricsPlatformOutcome[];
  readonly errorMessage: string | null;
}

export interface CreatorPost {
  readonly postId?: string | null;
  readonly title: string;
  readonly url: string | null;
  readonly publishedAt?: number | null;
  readonly views: number | null;
  readonly likes: number | null;
  readonly comments: number | null;
  readonly favorites: number | null;
  readonly shares: number | null;
  readonly extra?: Record<string, unknown>;
}

export interface PlatformMetricsCollection {
  readonly status: "ok" | "not_logged_in" | "failed";
  readonly items?: readonly CollectedRecordMetrics[];
  readonly posts?: readonly CreatorPost[];
  readonly message?: string;
}

export interface PlatformMetricsCollector {
  readonly platformId: string;
  collect(driver: BrowserDriver, targets: readonly MetricsSyncTarget[]): Promise<PlatformMetricsCollection>;
}
