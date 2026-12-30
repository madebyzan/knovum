import type { BrowserDriver } from "../drivers/driver-contract";

export type AdapterPlatformId =
  | "wechat_official"
  | "xiaohongshu"
  | "zhihu"
  | "juejin"
  | "csdn"
  | "bilibili"
  | "douyin"
  | "wechat_channels"
  | "x"
  | "linkedin"
  | "reddit"
  | "youtube"
  | "instagram";

export type AdapterDispatchStatus =
  | "preflight"
  | "opening_browser"
  | "waiting_login"
  | "uploading_assets"
  | "filling_content"
  | "awaiting_upload"
  | "verifying"
  | "ready_to_publish"
  | "partial_filled"
  | "scheduled"
  | "published"
  | "failed";

export type AdapterFailureCategory =
  | "not_logged_in"
  | "selector_changed"
  | "editor_rejected"
  | "upload_failed"
  | "driver_offline"
  | "timeout"
  | "unknown";

export type FieldCheckStatus = "verified" | "missing" | "mismatch" | "skipped";

export interface FieldDiagnostic {
  readonly field: string;
  readonly status: FieldCheckStatus;
  readonly expectedSummary?: string;
  readonly actualSummary?: string;
  readonly message?: string;
}

export interface AdapterThreadSegment {
  readonly id: string;
  readonly text: string;
  readonly assetIds: readonly string[];
}

export interface AdapterPayload {
  readonly title: string;
  readonly subtitle?: string | null;
  readonly digest?: string | null;
  readonly bodyMarkdown: string;
  readonly bodyHtml: string;
  readonly plainText: string;
  readonly threadItems: readonly AdapterThreadSegment[];
  readonly tags: readonly string[];
  readonly themeId?: string | null;
  readonly coverAssetId?: string | null;
  readonly subreddit?: string | null;
  readonly scheduledAt?: number | null;
  readonly postMode?: string | null;
  readonly assetIds: readonly string[];
}

export interface AdapterAsset {
  readonly assetId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly kind?: string;
  readonly localPath: string;
  readonly width?: number | null;
  readonly height?: number | null;
  readonly byteSize: number;
}

export interface AdapterJob {
  readonly recordId: string;
  readonly platformId: AdapterPlatformId;
  readonly composeUrl?: string;
  readonly payload: AdapterPayload;
  readonly assets: readonly AdapterAsset[];
}

export interface JobProgressReport {
  readonly status: AdapterDispatchStatus;
  readonly failureCategory?: AdapterFailureCategory;
  readonly diagnostics?: readonly FieldDiagnostic[];
  readonly screenshotBase64?: string | null;
  readonly stepMessage?: string;
  readonly externalUrl?: string;
  readonly errorMessage?: string;
}

export type ProgressCallback = (report: JobProgressReport) => void | Promise<void>;

export interface AdapterRunContext {
  readonly driver: BrowserDriver;
  readonly tabId: string;
  readonly job: AdapterJob;
  readonly readAssetBase64: (asset: AdapterAsset) => Promise<string | null>;
  readonly report: ProgressCallback;
}

export interface PlatformAdapter {
  readonly id: AdapterPlatformId;
  readonly displayName: string;
  composeUrl(job: AdapterJob): string;
  readonly loginCheck: {
    readonly urlPatterns: readonly RegExp[];
    readonly domExpr?: string;
  };
  readyExpr(job: AdapterJob): string;
  resolveRedirect?(ctx: AdapterRunContext, currentUrl: string): Promise<string | null>;
  uploadInitialMedia?(ctx: AdapterRunContext): Promise<FieldDiagnostic[]>;
  fillFields(ctx: AdapterRunContext): Promise<FieldDiagnostic[]>;
  readonly uploadDoneExpr?: string | ((job: AdapterJob) => string | null);
  readonly needsFocusForAfterUpload?: boolean;
  afterUpload?(ctx: AdapterRunContext): Promise<FieldDiagnostic[]>;
  readonly publishButtonExpr: string;
}

export interface PreflightProbe {
  readonly state: "ready" | "redirect" | "not_logged_in" | "selector_changed";
  readonly url: string;
  readonly redirectUrl?: string;
  readonly reason?: string;
}

export interface RunAdapterOptions {
  readonly driver: BrowserDriver;
  readonly adapter: PlatformAdapter;
  readonly job: AdapterJob;
  readonly readAssetBase64: (asset: AdapterAsset) => Promise<string | null>;
  readonly report: ProgressCallback;
  readonly onDraftReady?: (
    tabId: string,
    finalUrl: string,
    report: JobProgressReport,
  ) => void | Promise<void>;
  readonly loginTimeoutMs?: number;
  readonly readyTimeoutMs?: number;
  readonly uploadTimeoutMs?: number;
}

export function resolveCoverImageAsset(job: AdapterJob): AdapterAsset | null {
  const images = job.assets.filter((a) => a.mimeType.startsWith("image/") && Boolean(a.localPath));
  if (job.payload.coverAssetId) {
    const explicit = images.find((a) => a.assetId === job.payload.coverAssetId);
    if (explicit) return explicit;
  }
  return images[0] ?? null;
}

export function normalizeUniqueTags(rawTags: readonly string[], maxCount: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawTags) {
    const clean = raw.replace(/^#+/u, "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

export function fieldOk(field: string, actualSummary?: string, expectedSummary?: string): FieldDiagnostic {
  return {
    field,
    status: "verified",
    ...(expectedSummary ? { expectedSummary } : {}),
    ...(actualSummary ? { actualSummary } : {}),
  };
}

export function fieldMissing(field: string, message: string): FieldDiagnostic {
  return { field, status: "missing", message };
}

export function fieldMismatch(
  field: string,
  expectedSummary: string,
  actualSummary: string,
  message?: string,
): FieldDiagnostic {
  return {
    field,
    status: "mismatch",
    expectedSummary,
    actualSummary,
    ...(message ? { message } : {}),
  };
}
