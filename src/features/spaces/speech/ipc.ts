import { Channel } from "@tauri-apps/api/core";

import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { ArchiveVoiceProfileRequest } from "../../../shared/contracts/generated/spaces/ArchiveVoiceProfileRequest";
import type { CreatePresetVoiceRequest } from "../../../shared/contracts/generated/spaces/CreatePresetVoiceRequest";
import type { CreateSpeechProjectRequest } from "../../../shared/contracts/generated/spaces/CreateSpeechProjectRequest";
import type { DeleteVoiceProfileRequest } from "../../../shared/contracts/generated/spaces/DeleteVoiceProfileRequest";
import type { GenerateSpeechProjectRequest } from "../../../shared/contracts/generated/spaces/GenerateSpeechProjectRequest";
import type { PresetVoice } from "../../../shared/contracts/generated/spaces/PresetVoice";
import type { PreviewVoiceRequest } from "../../../shared/contracts/generated/spaces/PreviewVoiceRequest";
import type { RenameVoiceProfileRequest } from "../../../shared/contracts/generated/spaces/RenameVoiceProfileRequest";
import type { ReviseVoiceProfileRequest } from "../../../shared/contracts/generated/spaces/ReviseVoiceProfileRequest";
import type { RunObservation } from "../../../shared/contracts/generated/spaces/RunObservation";
import type { SaveSpeechProjectRevisionRequest } from "../../../shared/contracts/generated/spaces/SaveSpeechProjectRevisionRequest";
import type { SpeechAudioOutput } from "../../../shared/contracts/generated/spaces/SpeechAudioOutput";
import type { SpeechGenerationProgress } from "../../../shared/contracts/generated/spaces/SpeechGenerationProgress";
import type { SpeechPreviewAudioChunk } from "../../../shared/contracts/generated/spaces/SpeechPreviewAudioChunk";
import type { SpeechProjectOverview } from "../../../shared/contracts/generated/spaces/SpeechProjectOverview";
import type { SpeechProjectSnapshot } from "../../../shared/contracts/generated/spaces/SpeechProjectSnapshot";
import type { TranslateVideoDubbingRequest } from "../../../shared/contracts/generated/spaces/TranslateVideoDubbingRequest";
import type { UnarchiveVoiceProfileRequest } from "../../../shared/contracts/generated/spaces/UnarchiveVoiceProfileRequest";
import type { VideoTranslation } from "../../../shared/contracts/generated/spaces/VideoTranslation";
import type { VoiceLibraryRevision } from "../../../shared/contracts/generated/spaces/VoiceLibraryRevision";
import type { VoiceProfileHistory } from "../../../shared/contracts/generated/spaces/VoiceProfileHistory";

export function listVoiceRevisions() {
  return invokeCommand<VoiceLibraryRevision[]>("plugin:spaces|list_voice_revisions");
}

export function listVoiceProfiles() {
  return invokeCommand<VoiceProfileHistory[]>("plugin:spaces|list_voice_profiles");
}

export function renameVoiceProfile(request: RenameVoiceProfileRequest) {
  return invokeCommand<void>("plugin:spaces|rename_voice_profile", { request });
}

export function reviseVoiceProfile(request: ReviseVoiceProfileRequest) {
  return invokeCommand<void>("plugin:spaces|revise_voice_profile", { request });
}

export function archiveVoiceProfile(request: ArchiveVoiceProfileRequest) {
  return invokeCommand<void>("plugin:spaces|archive_voice_profile", { request });
}

export function unarchiveVoiceProfile(request: UnarchiveVoiceProfileRequest) {
  return invokeCommand<void>("plugin:spaces|unarchive_voice_profile", { request });
}

export function deleteVoiceProfile(request: DeleteVoiceProfileRequest) {
  return invokeCommand<void>("plugin:spaces|delete_voice_profile", { request });
}

function progressChannel(progress: (value: SpeechGenerationProgress) => void) {
  const channel = new Channel<SpeechGenerationProgress>();
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- Tauri Channels use onmessage.
  channel.onmessage = progress;
  return channel;
}

export function previewVoice(
  request: PreviewVoiceRequest,
  progress: (value: SpeechGenerationProgress) => void,
  audioChunk: (value: SpeechPreviewAudioChunk) => void,
) {
  const onAudioChunk = new Channel<SpeechPreviewAudioChunk>();
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- Tauri Channels use onmessage.
  onAudioChunk.onmessage = audioChunk;
  return invokeCommand<SpeechAudioOutput>("plugin:spaces|preview_voice", {
    request,
    onProgress: progressChannel(progress),
    onAudioChunk,
  });
}

export function generateSpeechProject(request: GenerateSpeechProjectRequest) {
  return invokeCommand<RunObservation>("plugin:spaces|generate_speech_project", { request });
}

export function cancelSpeechGeneration(jobId: string) {
  return invokeCommand<boolean>("plugin:spaces|cancel_speech_generation", { jobId });
}

export function discardSpeechPreview(path: string) {
  return invokeCommand<void>("plugin:spaces|discard_speech_preview", { path });
}

export function getSpeechProject(projectId: string) {
  return invokeCommand<SpeechProjectSnapshot>("plugin:spaces|get_speech_project", { projectId });
}

export function saveSpeechProjectRevision(request: SaveSpeechProjectRevisionRequest) {
  return invokeCommand<SpeechProjectSnapshot>("plugin:spaces|save_speech_project_revision", { request });
}

export function translateVideoDubbing(request: TranslateVideoDubbingRequest) {
  return invokeCommand<RunObservation>("plugin:spaces|translate_video_dubbing", { request });
}

export function getVideoTranslationRun(projectId: string, expectedRevision: number) {
  return invokeCommand<RunObservation | null>("plugin:spaces|get_video_translation_run", {
    projectId,
    expectedRevision,
  });
}

export function getVideoTranslation(runId: string) {
  return invokeCommand<VideoTranslation>("plugin:spaces|get_video_translation", { runId });
}

export function createPresetVoice(request: CreatePresetVoiceRequest) {
  return invokeCommand<VoiceLibraryRevision>("plugin:spaces|create_preset_voice", { request });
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

export function listPresetVoices() {
  return invokeCommand<PresetVoice[]>("plugin:spaces|list_preset_voices");
}
