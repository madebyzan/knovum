import type { CreateCandidateVoiceRequest } from "../../shared/contracts/generated/spaces/CreateCandidateVoiceRequest";
import type { DraftVoiceCandidateRequest } from "../../shared/contracts/generated/spaces/DraftVoiceCandidateRequest";
import type { RunObservation } from "../../shared/contracts/generated/spaces/RunObservation";
import type { VoiceCandidate } from "../../shared/contracts/generated/spaces/VoiceCandidate";
import type { VoiceLibraryRevision } from "../../shared/contracts/generated/spaces/VoiceLibraryRevision";
import { invokeCommand } from "../ipc/invoke-command";

export function draftVoiceCandidate(request: DraftVoiceCandidateRequest) {
  return invokeCommand<RunObservation>("plugin:voices|draft_voice_candidate", { request });
}
export function getVoiceCandidate(candidateId: string) {
  return invokeCommand<VoiceCandidate>("plugin:voices|get_voice_candidate", { candidateId });
}
export function listVoiceCandidates() {
  return invokeCommand<VoiceCandidate[]>("plugin:voices|list_voice_candidates");
}
export function getActiveVoiceCandidateRun() {
  return invokeCommand<RunObservation | null>("plugin:voices|get_active_voice_candidate_run");
}
export function markVoiceCandidateAuditioned(candidateId: string) {
  return invokeCommand<VoiceCandidate>("plugin:voices|mark_voice_candidate_auditioned", { candidateId });
}
export function discardVoiceCandidate(candidateId: string) {
  return invokeCommand<void>("plugin:voices|discard_voice_candidate", { candidateId });
}
export function createCandidateVoice(request: CreateCandidateVoiceRequest) {
  return invokeCommand<VoiceLibraryRevision>("plugin:voices|create_candidate_voice", { request });
}
