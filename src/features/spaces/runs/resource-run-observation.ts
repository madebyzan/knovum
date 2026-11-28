import { debounce } from "es-toolkit";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { i18n } from "../../../foundation/i18n/instance";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import { queryClient } from "../../../foundation/query/query-client";
import type { ActiveTaskStatus } from "../../../foundation/tasks/task-model";
import { useTaskStore } from "../../../foundation/tasks/task-store";
import type { RunObservation } from "../contracts/generated/RunObservation";
import { runStateLabelKey } from "../runs/run-state-label";
import { useSpaceStore } from "../session/space-store";
import { resourcePublicationQueryKey } from "./resource-publication-query";
import { createRunAudience, type RunListener } from "./run-audience";
import { requestRunControl } from "./run-control";
import { loadLatestRunFailure } from "./run-failure";
import { observeRun } from "./run-observation";
import { runOutputNodeId } from "./run-output";

const audience = createRunAudience();
let openVoiceLibrary: (() => Promise<void>) | undefined;

export function registerVoiceLibraryRunNavigation(handler: () => Promise<void>) {
  openVoiceLibrary = handler;
  return () => {
    if (openVoiceLibrary === handler) openVoiceLibrary = undefined;
  };
}

async function openResourceRun(run: RunObservation) {
  if (run.scope.kind === "space") {
    await useSpaceStore().openSpace(run.scope.spaceId);
    return;
  }
  if (!openVoiceLibrary) throw new Error("Voice library navigation is unavailable");
  await openVoiceLibrary();
}

function refreshRunSpace(run: RunObservation) {
  if (run.scope.kind !== "space") return;
  const space = useSpaceStore();
  if (space.activeSpaceId !== run.scope.spaceId) return;
  void space.refreshActiveSpace().catch((cause: unknown) => toast.error(getErrorMessage(cause)));
}

async function reportRunFailure(
  runId: string,
  state: RunObservation["state"],
  stateVersion: number,
  isCurrent: (version: number) => boolean,
) {
  const tasks = useTaskStore();
  try {
    const reason = await loadLatestRunFailure(runId);
    if (!isCurrent(stateVersion)) return;
    tasks.fail(runId, reason ?? i18n.global.t(runStateLabelKey(state)));
  } catch {
    if (!isCurrent(stateVersion)) return;
    tasks.fail(runId, i18n.global.t(runStateLabelKey(state)));
  }
}

function runScope(run: RunObservation) {
  if (run.scope.kind !== "space") return undefined;
  const spaceId = run.scope.spaceId;
  const space = useSpaceStore().spaces?.find((candidate) => candidate.id === spaceId);
  return space ? { kind: "space" as const, id: space.id, label: space.title } : undefined;
}

function runSubject(run: RunObservation, label: string) {
  return run.kind === "action" && run.scope.kind === "space"
    ? { kind: "node" as const, id: runOutputNodeId(run.id), label }
    : undefined;
}

function runActiveStatus(run: RunObservation): ActiveTaskStatus {
  if (run.waitReason === "executor") return "running";
  if (run.state === "queued") return "queued";
  if (run.state === "waiting" || run.state === "paused") return "attention";
  return "running";
}

function runStatusMessage(run: RunObservation): string | undefined {
  if (run.activity) {
    if (run.activity.kind === "stage") {
      const key = `spaces.creation.stages.${run.activity.stage}`;
      return i18n.global.te(key) ? i18n.global.t(key) : run.activity.stage;
    }
    return run.activity.message;
  }
  return run.state === "running" ? undefined : i18n.global.t(runStateLabelKey(run.state));
}

function runProgress(run: RunObservation): number | undefined {
  return run.activity?.kind === "stage" ? run.activity.progress : undefined;
}

function syncActiveTask(tasks: ReturnType<typeof useTaskStore>, run: RunObservation) {
  tasks.setStatus(run.id, runActiveStatus(run));
  tasks.setStatusMessage(run.id, runStatusMessage(run));
  const progress = runProgress(run);
  if (progress !== undefined) tasks.progress(run.id, progress);
  else tasks.indeterminate(run.id);
}

export function observeResourceRun(run: RunObservation, title: string, onUpdate?: RunListener) {
  const { listeners, release } = audience.join(run.id, onUpdate);
  if (!listeners) return release;
  const tasks = useTaskStore();
  const scope = runScope(run);
  const subject = runSubject(run, title);
  const initialStatus = runStatusMessage(run);
  const initialProgress = runProgress(run);
  tasks.restoreRunning(
    {
      id: run.id,
      title,
      status: runActiveStatus(run),
      durable: true,
      startedAt: run.createdAt,
      ...(scope ? { scope } : {}),
      ...(subject ? { subject } : {}),
      ...(initialStatus !== undefined ? { statusMessage: initialStatus } : {}),
      ...(initialProgress !== undefined ? { progress: initialProgress } : {}),
    },
    () => cancelResourceRun(run.id),
  );
  tasks.setOpen(run.id, () => openResourceRun(run));
  const refreshCanvas = debounce(() => refreshRunSpace(run), 400);
  let latestStateVersion = run.stateVersion;
  observeRun(run.id, {
    update: (next) => {
      const stateChanged = next.stateVersion !== latestStateVersion;
      latestStateVersion = next.stateVersion;
      for (const listener of listeners) listener(next);
      if (stateChanged) refreshCanvas();
      if (next.state === "succeeded") tasks.succeed(next.id);
      else if (next.state === "failed" || next.state === "completed_with_errors") {
        void reportRunFailure(
          next.id,
          next.state,
          next.stateVersion,
          (stateVersion) => stateVersion === latestStateVersion,
        );
      } else if (next.state === "cancelled") tasks.cancelled(next.id);
      else syncActiveTask(tasks, next);
    },
    error: (cause) => tasks.fail(run.id, getErrorMessage(cause)),
    finished: () => {
      audience.leave(run.id);
      refreshCanvas.cancel();
      if (run.scope.kind === "space")
        void queryClient.invalidateQueries({ queryKey: resourcePublicationQueryKey(run.scope.spaceId) });
      refreshRunSpace(run);
    },
  });
  return release;
}

export async function restoreResourceRuns() {
  const runs = await invokeCommand<RunObservation[]>("plugin:spaces|list_active_resource_runs");
  for (const run of runs) {
    const title = i18n.global.t(
      run.scope.kind === "application"
        ? "spaces.speech.voice.candidate.generate"
        : "spaces.creation.shared.resourceTask",
    );
    observeResourceRun(run, title);
  }
}

export function cancelResourceRun(runId: string): Promise<void> {
  return requestRunControl("cancel", runId);
}
