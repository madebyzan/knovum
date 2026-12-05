// Generated from Rust contracts. Do not edit.
import type { DictationSnapshot } from "../dictation/DictationSnapshot";
import type { EnrichmentJobUpdate } from "../spaces/EnrichmentJobUpdate";
import type { AppExitRequest } from "./AppExitRequest";
import type { UpdateSnapshot } from "./UpdateSnapshot";

export const tauriEvents = {
  commandsRun: "knovum://commands/run",
  enrichmentUpdated: "knovum://enrichment/updated",
  enrichmentFailed: "knovum://enrichment/failed",
  dictationState: "knovum://dictation/state",
  appExitRequested: "knovum://app/exit-requested",
  updaterState: "knovum://updater/state",
} as const;

export interface TauriEventMap {
  "knovum://commands/run": string;
  "knovum://enrichment/updated": EnrichmentJobUpdate;
  "knovum://enrichment/failed": string;
  "knovum://dictation/state": DictationSnapshot;
  "knovum://app/exit-requested": AppExitRequest;
  "knovum://updater/state": UpdateSnapshot;
}
