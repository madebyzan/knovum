export type AdapterPlatformId =
  | "wechat_official"
  | "xiaohongshu"
  | "zhihu"
  | "juejin"
  | "csdn"
  | "x"
  | "linkedin"
  | "reddit"
  | "youtube";

export type AdapterStatus =
  | "opening_browser"
  | "waiting_login"
  | "filling_content"
  | "uploading_assets"
  | "ready_to_publish"
  | "fallback_copied"
  | "failed";

export interface AdapterThreadSegment {
  id: string;
  text: string;
  assetIds: string[];
}

export interface AdapterPayload {
  title: string;
  subtitle?: string | null;
  digest?: string | null;
  bodyMarkdown: string;
  bodyHtml: string;
  plainText: string;
  threadItems: AdapterThreadSegment[];
  tags: string[];
  themeId?: string | null;
  coverAssetId?: string | null;
  subreddit?: string | null;
  assetIds: string[];
}

export interface AdapterAssetBlob {
  assetId: string;
  fileName: string;
  mimeType: string;
  base64: string;
  localPath?: string;
}

export interface AdapterRunJob {
  recordId?: string;
  platformId: AdapterPlatformId;
  payload: AdapterPayload;
  assets: AdapterAssetBlob[];
}

export interface AdapterFillOutcome {
  status: "ready_to_publish" | "fallback_copied" | "failed";
  filledFields: string[];
  missingFields: string[];
  stepMessage: string;
}

export type AdapterProgressReporter = (status: AdapterStatus, stepMessage: string) => void | Promise<void>;

export interface PlatformDomAdapter {
  readonly platformId: AdapterPlatformId;
  readonly displayName: string;
  readonly loginUrlHints: readonly string[];
  readonly loginSelectors: readonly string[];
  readonly publishButtonSelectors: readonly string[];
  resolveNextNavigationUrl?: (doc: Document, url: string, job: AdapterRunJob) => string | null;
  fill: (
    doc: Document,
    payload: AdapterPayload,
    assets: AdapterAssetBlob[],
    report: AdapterProgressReporter,
  ) => Promise<AdapterFillOutcome>;
}
