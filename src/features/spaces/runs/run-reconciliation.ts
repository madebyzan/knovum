import { i18n } from "../../../foundation/i18n/instance";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { ActiveTaskStatus } from "../../../foundation/tasks/task-model";
import type { RunObservation } from "../../../shared/contracts/generated/spaces/RunObservation";
import type { StepObservation } from "../../../shared/contracts/generated/spaces/StepObservation";
import { runStateLabelKey } from "./run-state-label";

/** Maps an unsettled Run's lifecycle state into its Task Center status. */
export function runActiveStatus(run: Pick<RunObservation, "state" | "waitReason">): ActiveTaskStatus {
  if (run.waitReason === "executor") return "running";
  if (run.state === "queued") return "queued";
  if (run.state === "waiting" || run.state === "paused") return "attention";
  return "running";
}

/** Maps a waiting or paused Run's reason to a concrete, honest status message key. */
function runWaitMessageKey(run: Pick<RunObservation, "state" | "waitReason">): string {
  if (run.state === "waiting") {
    if (run.waitReason === "external_reconciliation") return "spaces.runs.waitReasons.externalReconciliation";
    if (run.waitReason === "content_review") return "spaces.runs.waitReasons.contentReview";
  }
  return runStateLabelKey(run.state);
}

/** Formats a Run's live stage, agent activity message, or waiting/queued status label. */
export function runStatusMessage(run: Pick<RunObservation, "state" | "waitReason" | "activity">) {
  if (run.activity) {
    if (run.activity.kind === "stage") {
      const key = `spaces.creation.stages.${run.activity.stage}`;
      return i18n.global.te(key) ? i18n.global.t(key) : run.activity.stage;
    }
    return run.activity.message;
  }
  return run.state === "running" ? undefined : i18n.global.t(runWaitMessageKey(run));
}

/** Whether a non-running resource Run can be directly retried or resumed from the Task Center. */
export function canRecoverResourceRun(run: Pick<RunObservation, "state" | "waitReason">): boolean {
  return (run.state === "waiting" && run.waitReason === "external_reconciliation") || run.state === "paused";
}

/**
 * Recovers an interrupted or paused resource Run: retries steps blocked on external reconciliation
 * (expired lease / interruption), or resumes a paused Run through standard Run control.
 */
export async function recoverResourceRun(run: Pick<RunObservation, "id" | "state" | "waitReason">) {
  if (run.state === "paused") {
    await invokeCommand("plugin:spaces|resume_run", { runId: run.id });
    return;
  }
  if (run.state !== "waiting" || run.waitReason !== "external_reconciliation") return;
  const steps = await invokeCommand<StepObservation[]>("plugin:spaces|list_run_steps", { runId: run.id });
  const blocked = steps.filter(
    (step) => step.state === "blocked" && step.waitReason === "external_reconciliation",
  );
  if (blocked.length === 0) {
    throw new Error(i18n.global.t("spaces.runs.waitReasons.externalReconciliation"));
  }
  for (const step of blocked) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Reconcile blocked steps sequentially against current versions.
    await invokeCommand("plugin:spaces|reconcile_run_step", {
      stepId: step.id,
      expectedVersion: step.stateVersion,
      decision: "retry",
    });
  }
}
