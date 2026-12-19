import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import type { CreateSpeechProjectRequest } from "../../../../shared/contracts/generated/spaces/CreateSpeechProjectRequest";
import type { GenerateSpeechProjectRequest } from "../../../../shared/contracts/generated/spaces/GenerateSpeechProjectRequest";
import type { RunObservation } from "../../../../shared/contracts/generated/spaces/RunObservation";
import type { SaveSpeechProjectRevisionRequest } from "../../../../shared/contracts/generated/spaces/SaveSpeechProjectRevisionRequest";
import type { SpeechProjectOverview } from "../../../../shared/contracts/generated/spaces/SpeechProjectOverview";
import type { SpeechProjectSnapshot } from "../../../../shared/contracts/generated/spaces/SpeechProjectSnapshot";
import type { TranslateVideoDubbingRequest } from "../../../../shared/contracts/generated/spaces/TranslateVideoDubbingRequest";
import type { VideoTranslation } from "../../../../shared/contracts/generated/spaces/VideoTranslation";

export function generateSpeechProject(request: GenerateSpeechProjectRequest) {
  return invokeCommand<RunObservation>("plugin:spaces|generate_speech_project", { request });
}

export function loadSpeechProject(projectId: string) {
  return invokeCommand<SpeechProjectSnapshot>("plugin:spaces|get_speech_project", { projectId });
}

export function saveSpeechProjectRevision(request: SaveSpeechProjectRevisionRequest) {
  return invokeCommand<SpeechProjectSnapshot>("plugin:spaces|save_speech_project_revision", { request });
}

export function translateVideoDubbing(request: TranslateVideoDubbingRequest) {
  return invokeCommand<RunObservation>("plugin:spaces|translate_video_dubbing", { request });
}

export function loadVideoTranslationRun(projectId: string, expectedRevision: number) {
  return invokeCommand<RunObservation | null>("plugin:spaces|get_video_translation_run", {
    projectId,
    expectedRevision,
  });
}

export function loadVideoTranslation(runId: string) {
  return invokeCommand<VideoTranslation>("plugin:spaces|get_video_translation", { runId });
}

export function listSpeechProjects(spaceId: string, sourceNodeId: string) {
  return invokeCommand<SpeechProjectOverview[]>("plugin:spaces|list_speech_projects", {
    spaceId,
    sourceNodeId,
  });
}

export function createSpeechProject(request: CreateSpeechProjectRequest) {
  return invokeCommand<SpeechProjectOverview>("plugin:spaces|create_speech_project", { request });
}
