import { Channel } from "@tauri-apps/api/core";

import type { ArchiveVoiceProfileRequest } from "../../shared/contracts/generated/spaces/ArchiveVoiceProfileRequest";
import type { CreatePresetVoiceRequest } from "../../shared/contracts/generated/spaces/CreatePresetVoiceRequest";
import type { DeleteVoiceProfileRequest } from "../../shared/contracts/generated/spaces/DeleteVoiceProfileRequest";
import type { PresetVoice } from "../../shared/contracts/generated/spaces/PresetVoice";
import type { PreviewVoiceRequest } from "../../shared/contracts/generated/spaces/PreviewVoiceRequest";
import type { RenameVoiceProfileRequest } from "../../shared/contracts/generated/spaces/RenameVoiceProfileRequest";
import type { ReviseVoiceProfileRequest } from "../../shared/contracts/generated/spaces/ReviseVoiceProfileRequest";
import type { SpeechAudioOutput } from "../../shared/contracts/generated/spaces/SpeechAudioOutput";
import type { SpeechGenerationProgress } from "../../shared/contracts/generated/spaces/SpeechGenerationProgress";
import type { SpeechPreviewAudioChunk } from "../../shared/contracts/generated/spaces/SpeechPreviewAudioChunk";
import type { UnarchiveVoiceProfileRequest } from "../../shared/contracts/generated/spaces/UnarchiveVoiceProfileRequest";
import type { VoiceLibraryRevision } from "../../shared/contracts/generated/spaces/VoiceLibraryRevision";
import type { VoiceProfileHistory } from "../../shared/contracts/generated/spaces/VoiceProfileHistory";
import { invokeCommand } from "../ipc/invoke-command";

export function listVoiceRevisions() {
  return invokeCommand<VoiceLibraryRevision[]>("plugin:voices|list_voice_revisions");
}

export function listVoiceProfiles() {
  return invokeCommand<VoiceProfileHistory[]>("plugin:voices|list_voice_profiles");
}

export function renameVoiceProfile(request: RenameVoiceProfileRequest) {
  return invokeCommand<void>("plugin:voices|rename_voice_profile", { request });
}

export function reviseVoiceProfile(request: ReviseVoiceProfileRequest) {
  return invokeCommand<void>("plugin:voices|revise_voice_profile", { request });
}

export function archiveVoiceProfile(request: ArchiveVoiceProfileRequest) {
  return invokeCommand<void>("plugin:voices|archive_voice_profile", { request });
}

export function unarchiveVoiceProfile(request: UnarchiveVoiceProfileRequest) {
  return invokeCommand<void>("plugin:voices|unarchive_voice_profile", { request });
}

export function deleteVoiceProfile(request: DeleteVoiceProfileRequest) {
  return invokeCommand<void>("plugin:voices|delete_voice_profile", { request });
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
  return invokeCommand<SpeechAudioOutput>("plugin:voices|preview_voice", {
    request,
    onProgress: progressChannel(progress),
    onAudioChunk,
  });
}

export function cancelSpeechGeneration(jobId: string) {
  return invokeCommand<boolean>("plugin:spaces|cancel_speech_generation", { jobId });
}

export function discardSpeechPreview(path: string) {
  return invokeCommand<void>("plugin:voices|discard_speech_preview", { path });
}

export function createPresetVoice(request: CreatePresetVoiceRequest) {
  return invokeCommand<VoiceLibraryRevision>("plugin:voices|create_preset_voice", { request });
}

export function listPresetVoices() {
  return invokeCommand<PresetVoice[]>("plugin:voices|list_preset_voices");
}
