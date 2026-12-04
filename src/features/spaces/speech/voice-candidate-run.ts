import { getErrorMessage } from "../../../foundation/errors/error-format";
import { i18n } from "../../../foundation/i18n/instance";
import type { RunObservation } from "../../../shared/contracts/generated/spaces/RunObservation";
import type { VoiceCandidate } from "../../../shared/contracts/generated/spaces/VoiceCandidate";
import { observeResourceRun } from "../runs/resource-run-observation";
import { runStateLabelKey } from "../runs/run-state-label";
import { isRunTerminal } from "../runs/run-terminal-state";
import { getVoiceCandidate } from "./voice-candidate-ipc";

export function observeVoiceCandidateRun(
  run: RunObservation,
  succeeded: (candidate: VoiceCandidate) => void,
  settled: (error?: string) => void,
) {
  const finished = (observation: RunObservation) => {
    if (observation.state !== "succeeded") {
      settled(
        observation.state === "cancelled" ? undefined : i18n.global.t(runStateLabelKey(observation.state)),
      );
      return;
    }
    void getVoiceCandidate(observation.id)
      .then(succeeded)
      .catch((cause: unknown) => {
        settled(getErrorMessage(cause));
      });
  };
  if (isRunTerminal(run.state)) {
    finished(run);
    return undefined;
  }
  return observeResourceRun(run, i18n.global.t("spaces.speech.voice.candidate.generate"), (next) => {
    if (isRunTerminal(next.state)) finished(next);
  });
}
