import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import type { RunObservation } from "../../../../shared/contracts/generated/spaces/RunObservation";
import type { SpeechMediaSource } from "../../../../shared/contracts/generated/spaces/SpeechMediaSource";
import type { SpeechSourceSeparationPublication } from "../../../../shared/contracts/generated/spaces/SpeechSourceSeparationPublication";
import type { StartSpeechSourceSeparationRequest } from "../../../../shared/contracts/generated/spaces/StartSpeechSourceSeparationRequest";

export function startSpeechSourceSeparation(request: StartSpeechSourceSeparationRequest) {
  return invokeCommand<RunObservation>("plugin:spaces|start_speech_source_separation", { request });
}

export function listSourceSeparations(spaceId: string, source: SpeechMediaSource) {
  return invokeCommand<SpeechSourceSeparationPublication[]>("plugin:spaces|list_source_separations", {
    spaceId,
    source,
  });
}

export function loadLatestSourceSeparationRun(
  spaceId: string,
  sourceNodeId: string,
  source: SpeechMediaSource,
) {
  return invokeCommand<RunObservation | null>("plugin:spaces|get_latest_source_separation_run", {
    spaceId,
    sourceNodeId,
    source,
  });
}
