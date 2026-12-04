import { convertFileSrc } from "@tauri-apps/api/core";

import type { VoiceCandidate } from "../../../shared/contracts/generated/spaces/VoiceCandidate";
import type { VoiceLibraryRevision } from "../../../shared/contracts/generated/spaces/VoiceLibraryRevision";
import {
  createCandidateVoice,
  discardVoiceCandidate,
  markVoiceCandidateAuditioned,
} from "./voice-candidate-ipc";

export type PlayableVoiceCandidate = VoiceCandidate & { source: string };

export function presentVoiceCandidate(candidate: VoiceCandidate): PlayableVoiceCandidate {
  return { ...candidate, source: convertFileSrc(candidate.audio.path) };
}

export async function auditionVoiceCandidate(candidate: VoiceCandidate) {
  return presentVoiceCandidate(await markVoiceCandidateAuditioned(candidate.candidateId));
}

export function selectVoiceCandidate(candidate: VoiceCandidate, name: string): Promise<VoiceLibraryRevision> {
  return createCandidateVoice({
    candidateId: candidate.candidateId,
    name,
  });
}

export function rejectVoiceCandidate(candidate: VoiceCandidate) {
  return discardVoiceCandidate(candidate.candidateId);
}
