import { runStreamingAiCommand } from "../../../foundation/ai/ai-runtime";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import { listenEvent } from "../../../foundation/ipc/listen-event";
import type { SocialPostGenerationCommandRequest } from "../../../shared/contracts/generated/ai/SocialPostGenerationCommandRequest";
import type { SocialPostLength } from "../../../shared/contracts/generated/ai/SocialPostLength";
import type { SocialPostSourceFragment } from "../../../shared/contracts/generated/ai/SocialPostSourceFragment";
import type { SocialPostTone } from "../../../shared/contracts/generated/ai/SocialPostTone";
import type { TaskStreamEvent } from "../../../shared/contracts/generated/ai/TaskStreamEvent";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import { tauriEvents } from "../../../shared/contracts/generated/core/tauri-events";
import type { CollectPublishSourcesRequest } from "../../../shared/contracts/generated/spaces/CollectPublishSourcesRequest";
import type { CreatePublishDispatchRequest } from "../../../shared/contracts/generated/spaces/CreatePublishDispatchRequest";
import type { EmbeddedPublishBrowserDownload } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserDownload";
import type { EmbeddedPublishBrowserOpenTab } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserOpenTab";
import type { EmbeddedPublishBrowserUpdate } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUpdate";
import type { ExportPublishBundleRequest } from "../../../shared/contracts/generated/spaces/ExportPublishBundleRequest";
import type { FindInEmbeddedPublishBrowserRequest } from "../../../shared/contracts/generated/spaces/FindInEmbeddedPublishBrowserRequest";
import type { HostedPublishClipboardResult } from "../../../shared/contracts/generated/spaces/HostedPublishClipboardResult";
import type { HostPublishClipboardRequest } from "../../../shared/contracts/generated/spaces/HostPublishClipboardRequest";
import type { ListNodePublishSummariesRequest } from "../../../shared/contracts/generated/spaces/ListNodePublishSummariesRequest";
import type { ListPublishMetricsSeriesRequest } from "../../../shared/contracts/generated/spaces/ListPublishMetricsSeriesRequest";
import type { ListPublishRecordsRequest } from "../../../shared/contracts/generated/spaces/ListPublishRecordsRequest";
import type { NavigateEmbeddedPublishBrowserRequest } from "../../../shared/contracts/generated/spaces/NavigateEmbeddedPublishBrowserRequest";
import type { NodePublishSummary } from "../../../shared/contracts/generated/spaces/NodePublishSummary";
import type { OpenEmbeddedPublishBrowserRequest } from "../../../shared/contracts/generated/spaces/OpenEmbeddedPublishBrowserRequest";
import type { OpenManagedChromeLoginRequest } from "../../../shared/contracts/generated/spaces/OpenManagedChromeLoginRequest";
import type { PreparePublishCoverRequest } from "../../../shared/contracts/generated/spaces/PreparePublishCoverRequest";
import type { PublishCompanionSnapshot } from "../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishJobUpdate } from "../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishMetricsDailyPoint } from "../../../shared/contracts/generated/spaces/PublishMetricsDailyPoint";
import type { PublishMetricsSyncUpdate } from "../../../shared/contracts/generated/spaces/PublishMetricsSyncUpdate";
import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import type { PublishSourceNode } from "../../../shared/contracts/generated/spaces/PublishSourceNode";
import type { SetEmbeddedPublishBrowserZoomRequest } from "../../../shared/contracts/generated/spaces/SetEmbeddedPublishBrowserZoomRequest";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import type { StagePublishAssetRequest } from "../../../shared/contracts/generated/spaces/StagePublishAssetRequest";
import type { StagePublishMediaFileRequest } from "../../../shared/contracts/generated/spaces/StagePublishMediaFileRequest";
import type { StartPublishMetricsSyncRequest } from "../../../shared/contracts/generated/spaces/StartPublishMetricsSyncRequest";
import type { SyncEmbeddedPublishBrowserRequest } from "../../../shared/contracts/generated/spaces/SyncEmbeddedPublishBrowserRequest";
import type { UpdatePublishRecordStatusRequest } from "../../../shared/contracts/generated/spaces/UpdatePublishRecordStatusRequest";

export function collectPublishSources(request: CollectPublishSourcesRequest): Promise<PublishSourceNode[]> {
  return invokeCommand<PublishSourceNode[]>("plugin:spaces|collect_publish_sources", { request });
}

export function stagePublishAsset(request: StagePublishAssetRequest): Promise<StagedPublishAsset> {
  return invokeCommand<StagedPublishAsset>("plugin:spaces|stage_publish_asset", { request });
}

export function stagePublishMediaFile(request: StagePublishMediaFileRequest): Promise<StagedPublishAsset> {
  return invokeCommand<StagedPublishAsset>("plugin:spaces|stage_publish_media_file", { request });
}

export function preparePublishCover(request: PreparePublishCoverRequest): Promise<StagedPublishAsset> {
  return invokeCommand<StagedPublishAsset>("plugin:spaces|prepare_publish_cover", { request });
}

export function createPublishDispatch(request: CreatePublishDispatchRequest): Promise<PublishRecord> {
  return invokeCommand<PublishRecord>("plugin:spaces|create_publish_dispatch", { request });
}

export function updatePublishRecordStatus(request: UpdatePublishRecordStatusRequest): Promise<PublishRecord> {
  return invokeCommand<PublishRecord>("plugin:spaces|update_publish_record_status", { request });
}

export function listPublishRecords(request: ListPublishRecordsRequest): Promise<PublishRecord[]> {
  return invokeCommand<PublishRecord[]>("plugin:spaces|list_publish_records", { request });
}

export function listNodePublishSummaries(
  request: ListNodePublishSummariesRequest,
): Promise<NodePublishSummary[]> {
  return invokeCommand<NodePublishSummary[]>("plugin:spaces|list_node_publish_summaries", { request });
}

export function listPublishMetricsSeries(
  request: ListPublishMetricsSeriesRequest,
): Promise<PublishMetricsDailyPoint[]> {
  return invokeCommand<PublishMetricsDailyPoint[]>("plugin:spaces|list_publish_metrics_series", { request });
}

export function startPublishMetricsSync(
  request: StartPublishMetricsSyncRequest,
): Promise<PublishMetricsSyncUpdate> {
  return invokeCommand<PublishMetricsSyncUpdate>("plugin:spaces|start_publish_metrics_sync", { request });
}

export function deletePublishRecord(spaceId: string, recordId: string): Promise<void> {
  return invokeCommand<void>("plugin:spaces|delete_publish_record", { spaceId, recordId });
}

export function exportPublishBundle(request: ExportPublishBundleRequest): Promise<string> {
  return invokeCommand<string>("plugin:spaces|export_publish_bundle", { request });
}

export function hostPublishClipboardPayload(
  request: HostPublishClipboardRequest,
): Promise<HostedPublishClipboardResult> {
  return invokeCommand<HostedPublishClipboardResult>("plugin:spaces|host_publish_clipboard_payload", {
    request,
  });
}

export function getPublishCompanionStatus(): Promise<PublishCompanionSnapshot> {
  return invokeCommand<PublishCompanionSnapshot>("plugin:spaces|get_publish_companion_status");
}

export function openManagedChromeLogin(request: OpenManagedChromeLoginRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|open_managed_chrome_login", { request });
}

export function openEmbeddedPublishBrowser(request: OpenEmbeddedPublishBrowserRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|open_embedded_publish_browser", { request });
}

export function syncEmbeddedPublishBrowser(request: SyncEmbeddedPublishBrowserRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|sync_embedded_publish_browser", { request });
}

export function navigateEmbeddedPublishBrowser(
  request: NavigateEmbeddedPublishBrowserRequest,
): Promise<void> {
  return invokeCommand<void>("plugin:spaces|navigate_embedded_publish_browser", { request });
}

export function closeEmbeddedPublishBrowser(tabId: string): Promise<void> {
  return invokeCommand<void>("plugin:spaces|close_embedded_publish_browser", { tabId });
}

export function setEmbeddedPublishBrowserZoom(request: SetEmbeddedPublishBrowserZoomRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|set_embedded_publish_browser_zoom", { request });
}

export function findInEmbeddedPublishBrowser(request: FindInEmbeddedPublishBrowserRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|find_in_embedded_publish_browser", { request });
}

export function listenEmbeddedPublishBrowserUpdates(
  handler: (update: EmbeddedPublishBrowserUpdate) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.embeddedPublishBrowserUpdated, handler);
}

export function listenEmbeddedPublishBrowserOpenTab(
  handler: (payload: EmbeddedPublishBrowserOpenTab) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.embeddedPublishBrowserOpenTab, handler);
}

export function listenEmbeddedPublishBrowserDownload(
  handler: (payload: EmbeddedPublishBrowserDownload) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.embeddedPublishBrowserDownload, handler);
}

export function listenPublishJobUpdates(handler: (update: PublishJobUpdate) => void): Promise<() => void> {
  return listenEvent(tauriEvents.publishJobUpdated, handler);
}

export function listenPublishMetricsSyncUpdates(
  handler: (update: PublishMetricsSyncUpdate) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.publishMetricsSyncUpdated, handler);
}

interface StreamSocialPostInput {
  platformId: SocialPlatformId;
  platformGuide: string;
  tone: SocialPostTone;
  length: SocialPostLength;
  targetLanguage: string;
  includeCitations: boolean;
  audience?: string | undefined;
  customInstruction?: string | undefined;
  previousDraft?: string | undefined;
  visualAssetPath?: string | undefined;
  sources: SocialPostSourceFragment[];
  jobId: string;
  target?: TaskTarget | undefined;
  onEvent: (event: TaskStreamEvent) => void;
  signal: AbortSignal;
}

export function generateSocialPostStream(input: StreamSocialPostInput): Promise<string> {
  return runStreamingAiCommand<SocialPostGenerationCommandRequest>({
    command: "plugin:spaces|prepare_social_post_stream",
    purpose: "writing",
    target: input.target,
    jobId: input.jobId,
    onEvent: input.onEvent,
    signal: input.signal,
    buildRequest: (target) => ({
      target,
      platformId: input.platformId,
      platformGuide: input.platformGuide,
      tone: input.tone,
      length: input.length,
      targetLanguage: input.targetLanguage,
      includeCitations: input.includeCitations,
      ...(input.audience ? { audience: input.audience } : {}),
      ...(input.customInstruction ? { customInstruction: input.customInstruction } : {}),
      ...(input.previousDraft ? { previousDraft: input.previousDraft } : {}),
      ...(input.visualAssetPath ? { visualAssetPath: input.visualAssetPath } : {}),
      sources: input.sources,
    }),
  });
}
