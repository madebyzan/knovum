import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import type { DraftVoiceCandidateRequest } from "../../shared/contracts/generated/spaces/DraftVoiceCandidateRequest";
import type { StrictOmit } from "../../shared/contracts/strict-omit";
import { admitAiRequirements } from "../ai/ai-readiness-admission";
import { cancelResourceRun, observeResourceRun } from "../runs/resource-run-observation";
import { draftVoiceCandidate } from "./voice-candidate-ipc";
import { cancelSpeechGeneration } from "./voice-ipc";

export type VoiceCandidateDraftInput = StrictOmit<DraftVoiceCandidateRequest, "requestId">;

export function useVoiceCandidateSubmission() {
  const { t } = useI18n();
  const pending = shallowRef<{ id: string; cancelRequested: boolean }>();
  const jobId = computed(() => pending.value?.id);

  async function start(input: VoiceCandidateDraftInput) {
    const job = { id: crypto.randomUUID(), cancelRequested: false };
    pending.value = job;
    try {
      if (!(await admitAiRequirements([{ kind: "localModel", model: input.model }]))) return undefined;
      const run = await draftVoiceCandidate({ ...input, requestId: job.id });
      observeResourceRun(run, t("spaces.speech.voice.candidate.generate"));
      if (job.cancelRequested) await cancelResourceRun(run.id);
      return run;
    } finally {
      if (pending.value === job) pending.value = undefined;
    }
  }
  async function cancel() {
    const job = pending.value;
    if (!job) return;
    job.cancelRequested = true;
    await cancelSpeechGeneration(job.id);
  }
  return { jobId, start, cancel };
}
