import { computed, onScopeDispose, readonly, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { preferredLocalModel } from "../../../../foundation/ai/local-model-choice";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { cancelResourceRun, observeResourceRun } from "../../../../foundation/runs/resource-run-observation";
import { runStateLabelKey } from "../../../../foundation/runs/run-state-label";
import { isRunTerminal } from "../../../../foundation/runs/run-terminal-state";
import type { LocalModelId } from "../../../../shared/contracts/generated/ai/LocalModelId";
import type { RunObservation } from "../../../../shared/contracts/generated/spaces/RunObservation";
import type { SpeechMediaSource } from "../../../../shared/contracts/generated/spaces/SpeechMediaSource";
import { loadLatestSourceSeparationRun, startSpeechSourceSeparation } from "./source-separation-ipc";

export function useSourceSeparation() {
  const { t } = useI18n();
  const activeRunId = shallowRef<string>();
  const runState = shallowRef<RunObservation["state"]>();
  const isPreparing = shallowRef(false);
  const isCancelling = shallowRef(false);
  const isBusy = computed(() => isPreparing.value || isCancelling.value);
  const error = shallowRef<string>();
  let stopObservation: (() => unknown) | undefined;
  let observationEpoch = 0;

  function reset() {
    observationEpoch += 1;
    stopObservation?.();
    stopObservation = undefined;
    activeRunId.value = undefined;
    runState.value = undefined;
    isPreparing.value = false;
    isCancelling.value = false;
    error.value = undefined;
  }

  function settle(run: RunObservation) {
    runState.value = run.state;
    activeRunId.value = undefined;
    error.value = ["succeeded", "cancelled"].includes(run.state) ? undefined : t(runStateLabelKey(run.state));
  }

  function observe(run: RunObservation, currentEpoch: number) {
    runState.value = run.state;
    if (isRunTerminal(run.state)) {
      settle(run);
      return;
    }
    activeRunId.value = run.id;
    stopObservation = observeResourceRun(run, t("spaces.speech.separation.task"), (next) => {
      if (currentEpoch !== observationEpoch) return;
      runState.value = next.state;
      if (!isRunTerminal(next.state)) return;
      stopObservation?.();
      stopObservation = undefined;
      settle(next);
    });
  }

  async function restore(spaceId: string, sourceNodeId: string, source: SpeechMediaSource) {
    reset();
    const currentEpoch = observationEpoch;
    isPreparing.value = true;
    try {
      const run = await loadLatestSourceSeparationRun(spaceId, sourceNodeId, source);
      if (run && currentEpoch === observationEpoch) observe(run, currentEpoch);
    } catch (cause) {
      if (currentEpoch === observationEpoch) error.value = getErrorMessage(cause);
    } finally {
      if (currentEpoch === observationEpoch) isPreparing.value = false;
    }
  }

  function observeStartedRun(run: RunObservation, currentEpoch: number) {
    // The shared observer owns task lifetime and refreshes published nodes even after selection changes.
    if (currentEpoch !== observationEpoch || isRunTerminal(run.state))
      observeResourceRun(run, t("spaces.speech.separation.task"));
    if (currentEpoch === observationEpoch) observe(run, currentEpoch);
  }

  async function start(
    spaceId: string,
    sourceNodeId: string,
    source: SpeechMediaSource,
    model?: LocalModelId,
  ) {
    if (isBusy.value || activeRunId.value) return;
    const currentEpoch = ++observationEpoch;
    isPreparing.value = true;
    error.value = undefined;
    runState.value = undefined;
    try {
      const separationModel = model ?? (await preferredLocalModel("speechSeparation"));
      if (!separationModel) return;
      const run = await startSpeechSourceSeparation({
        requestId: crypto.randomUUID(),
        spaceId,
        sourceNodeId,
        source,
        model: separationModel,
        vocalsLabel: t("spaces.speech.separation.stems.vocals"),
        backgroundLabel: t("spaces.speech.separation.stems.background"),
      });
      observeStartedRun(run, currentEpoch);
    } catch (cause) {
      if (currentEpoch === observationEpoch) error.value = getErrorMessage(cause);
    } finally {
      if (currentEpoch === observationEpoch) isPreparing.value = false;
    }
  }

  async function cancel() {
    const runId = activeRunId.value;
    const currentEpoch = observationEpoch;
    if (!runId || isCancelling.value) return;
    isCancelling.value = true;
    try {
      await cancelResourceRun(runId);
    } catch (cause) {
      if (currentEpoch === observationEpoch && activeRunId.value === runId)
        error.value = getErrorMessage(cause);
    } finally {
      if (currentEpoch === observationEpoch) isCancelling.value = false;
    }
  }

  onScopeDispose(reset);
  return {
    restore,
    activeRunId: readonly(activeRunId),
    isBusy: readonly(isBusy),
    isPreparing: readonly(isPreparing),
    isCancelling: readonly(isCancelling),
    runState: readonly(runState),
    error: readonly(error),
    start,
    cancel,
    reset,
  };
}
