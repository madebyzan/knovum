// Generated from Rust contracts. Do not edit.
import type { DictationSnapshot } from "../dictation/DictationSnapshot";
import type { LocalGatewayChangeEvent } from "../settings/LocalGatewayChangeEvent";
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
  quickCaptureOpened: "knovum://quick-capture/opened",
  quickCaptureNavigate: "knovum://quick-capture/navigate",
  notificationNavigate: "knovum://notifications/navigate",
  notificationAlert: "knovum://notifications/alert",
  publishJobUpdated: "knovum://spaces/publish-job-updated",
  publishMetricsSyncUpdated: "knovum://spaces/publish-metrics-sync-updated",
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
  "knovum://quick-capture/opened": QuickCaptureOpenedPayload;
  "knovum://quick-capture/navigate": QuickCaptureNavigatePayload;
  "knovum://notifications/navigate": DesktopNotificationTarget;
  "knovum://notifications/alert": DesktopNotificationAlert;
  "knovum://spaces/publish-job-updated": PublishJobUpdate;
  "knovum://spaces/publish-metrics-sync-updated": PublishMetricsSyncUpdate;
}
