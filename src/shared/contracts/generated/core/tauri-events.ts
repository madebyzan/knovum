// Generated from Rust contracts. Do not edit.
import type { AgentApprovalRequest } from "../ai/AgentApprovalRequest";
import type { DictationSnapshot } from "../dictation/DictationSnapshot";
import type { LocalGatewayChangeEvent } from "../settings/LocalGatewayChangeEvent";
import type { EmbeddedPublishBrowserDownload } from "../spaces/EmbeddedPublishBrowserDownload";
import type { EmbeddedPublishBrowserOpenTab } from "../spaces/EmbeddedPublishBrowserOpenTab";
import type { EmbeddedPublishBrowserUpdate } from "../spaces/EmbeddedPublishBrowserUpdate";
import type { EnrichmentJobUpdate } from "../spaces/EnrichmentJobUpdate";
import type { PublishJobUpdate } from "../spaces/PublishJobUpdate";
import type { PublishMetricsSyncUpdate } from "../spaces/PublishMetricsSyncUpdate";
import type { AppExitRequest } from "./AppExitRequest";
import type { DesktopNotificationAlert } from "./DesktopNotificationAlert";
import type { DesktopNotificationTarget } from "./DesktopNotificationTarget";
import type { QuickCaptureNavigatePayload } from "./QuickCaptureNavigatePayload";
import type { QuickCaptureOpenedPayload } from "./QuickCaptureOpenedPayload";
import type { UpdateSnapshot } from "./UpdateSnapshot";

export const tauriEvents = {
  commandsRun: "knovum://commands/run",
  enrichmentUpdated: "knovum://enrichment/updated",
  enrichmentFailed: "knovum://enrichment/failed",
  dictationState: "knovum://dictation/state",
  appExitRequested: "knovum://app/exit-requested",
  updaterState: "knovum://updater/state",
  spacesExternalChanged: "knovum://spaces/external-changed",
  localGatewayChanged: "knovum://local-gateway/changed",
  cloudAccountChanged: "knovum://cloud-account/changed",
  quickCaptureOpened: "knovum://quick-capture/opened",
  quickCaptureNavigate: "knovum://quick-capture/navigate",
  notificationNavigate: "knovum://notifications/navigate",
  notificationAlert: "knovum://notifications/alert",
  agentApprovalRequested: "knovum://ai/agent-approval-requested",
  agentApprovalResolved: "knovum://ai/agent-approval-resolved",
  publishJobUpdated: "knovum://spaces/publish-job-updated",
  publishMetricsSyncUpdated: "knovum://spaces/publish-metrics-sync-updated",
  embeddedPublishBrowserUpdated: "knovum://publishing/browser-tab-updated",
  embeddedPublishBrowserOpenTab: "knovum://publishing/browser-open-tab",
  embeddedPublishBrowserDownload: "knovum://publishing/browser-download",
} as const;

export interface TauriEventMap {
  "knovum://commands/run": string;
  "knovum://enrichment/updated": EnrichmentJobUpdate;
  "knovum://enrichment/failed": string;
  "knovum://dictation/state": DictationSnapshot;
  "knovum://app/exit-requested": AppExitRequest;
  "knovum://updater/state": UpdateSnapshot;
  "knovum://spaces/external-changed": string;
  "knovum://local-gateway/changed": LocalGatewayChangeEvent;
  "knovum://cloud-account/changed": null;
  "knovum://quick-capture/opened": QuickCaptureOpenedPayload;
  "knovum://quick-capture/navigate": QuickCaptureNavigatePayload;
  "knovum://notifications/navigate": DesktopNotificationTarget;
  "knovum://notifications/alert": DesktopNotificationAlert;
  "knovum://ai/agent-approval-requested": AgentApprovalRequest;
  "knovum://ai/agent-approval-resolved": string;
  "knovum://spaces/publish-job-updated": PublishJobUpdate;
  "knovum://spaces/publish-metrics-sync-updated": PublishMetricsSyncUpdate;
  "knovum://publishing/browser-tab-updated": EmbeddedPublishBrowserUpdate;
  "knovum://publishing/browser-open-tab": EmbeddedPublishBrowserOpenTab;
  "knovum://publishing/browser-download": EmbeddedPublishBrowserDownload;
}
