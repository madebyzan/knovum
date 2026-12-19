import type { CreateCandidateVoiceRequest } from "../../shared/contracts/generated/spaces/CreateCandidateVoiceRequest";
import type { DraftVoiceCandidateRequest } from "../../shared/contracts/generated/spaces/DraftVoiceCandidateRequest";
import type { RunObservation } from "../../shared/contracts/generated/spaces/RunObservation";
import type { VoiceCandidate } from "../../shared/contracts/generated/spaces/VoiceCandidate";
import type { VoiceLibraryRevision } from "../../shared/contracts/generated/spaces/VoiceLibraryRevision";
import { invokeCommand } from "../ipc/invoke-command";

export function draftVoiceCandidate(request: DraftVoiceCandidateRequest) {
  return invokeCommand<RunObservation>("plugin:voices|draft_candidate", { request });
}
export function loadVoiceCandidate(candidateId: string) {
  return invokeCommand<VoiceCandidate>("plugin:voices|get_candidate", { candidateId });
}
export function listVoiceCandidates() {
  return invokeCommand<VoiceCandidate[]>("plugin:voices|list_candidates");
}
export function loadActiveVoiceCandidateRun() {
  return invokeCommand<RunObservation | null>("plugin:voices|get_active_candidate_run");
}
export function markVoiceCandidateAuditioned(candidateId: string) {
  return invokeCommand<VoiceCandidate>("plugin:voices|mark_candidate_auditioned", { candidateId });
}
export function discardVoiceCandidate(candidateId: string) {
  return invokeCommand<void>("plugin:voices|discard_candidate", { candidateId });
}
export function createCandidateVoice(request: CreateCandidateVoiceRequest) {
  return invokeCommand<VoiceLibraryRevision>("plugin:voices|create_profile_from_candidate", { request });
}
