import { debounce } from "es-toolkit";

import type { RunObservation } from "../../shared/contracts/generated/spaces/RunObservation";
import { toast } from "../../shared/ui/toast";
import { getErrorMessage } from "../errors/error-format";
import { i18n } from "../i18n/instance";
import { invokeCommand } from "../ipc/invoke-command";
import { queryClient } from "../query/query-client";
import { useTaskStore } from "../tasks/task-store";
import { resourcePublicationQueryKey } from "./resource-publication-query";
import { createRunAudience, type RunListener } from "./run-audience";
import { requestRunControl } from "./run-control";
import { loadLatestRunFailure } from "./run-failure";
import { observeRun } from "./run-observation";
import { runOutputNodeId } from "./run-output";
import {
  canRecoverResourceRun,
  recoverResourceRun,
  runActiveStatus,
  runStatusMessage,
} from "./run-reconciliation";
import { runStateLabelKey } from "./run-state-label";

interface SpaceRunHost {
  readonly activeSpaceId: string | null | undefined;
  readonly spaces: readonly { readonly id: string; readonly title: string }[] | undefined;
  readonly nodes: readonly { readonly id: string }[] | undefined;
  openSpace(spaceId: string): Promise<void>;
  refreshActiveSpace(): Promise<void>;
  requestReveal?(nodeIds: string[], mode: "focus"): void;
}

const audience = createRunAudience();
let openVoiceLibrary: (() => Promise<void>) | undefined;
let resolveSpaceHost: (() => SpaceRunHost) | undefined;

export function registerSpaceRunHost(resolver: () => SpaceRunHost) {
  resolveSpaceHost = resolver;
  return () => {
    if (resolveSpaceHost === resolver) resolveSpaceHost = undefined;
  };
}

export function registerVoiceLibraryRunNavigation(handler: () => Promise<void>) {
  openVoiceLibrary = handler;
  return () => {
    if (openVoiceLibrary === handler) openVoiceLibrary = undefined;
  };
}

async function openResourceRun(run: RunObservation) {
  if (run.scope.kind === "space") {
    const space = resolveSpaceHost?.();
    if (!space) throw new Error("Space navigation is unavailable");
    await space.openSpace(run.scope.spaceId);
    const outputId = run.kind === "action" ? runOutputNodeId(run.id) : undefined;
    if (outputId && space.nodes?.some(({ id }) => id === outputId))
      space.requestReveal?.([outputId], "focus");
    return;
  }
  if (!openVoiceLibrary) throw new Error("Voice library navigation is unavailable");
  await openVoiceLibrary();
}

function needsReservedOutputRefresh(run: RunObservation): boolean {
  if (run.kind !== "action" || run.scope.kind !== "space" || !run.activity) return false;
  const space = resolveSpaceHost?.();
  if (!space || space.activeSpaceId !== run.scope.spaceId || !Array.isArray(space.nodes)) return false;
  return !space.nodes.some(({ id }) => id === runOutputNodeId(run.id));
}

function refreshRunSpace(run: RunObservation) {
  if (run.scope.kind !== "space") return;
  const space = resolveSpaceHost?.();
  if (!space || space.activeSpaceId !== run.scope.spaceId) return;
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
  const space = resolveSpaceHost?.().spaces?.find((candidate) => candidate.id === spaceId);
  return space ? { kind: "space" as const, id: space.id, label: space.title } : undefined;
}

function runSubject(run: RunObservation, label: string) {
  return run.kind === "action" && run.scope.kind === "space"
    ? { kind: "node" as const, id: runOutputNodeId(run.id), label }
    : undefined;
}

function runProgress(run: RunObservation): number | undefined {
  return run.activity?.kind === "stage" ? run.activity.progressPct : undefined;
}

function syncRunRecovery(tasks: ReturnType<typeof useTaskStore>, run: RunObservation) {
  if (canRecoverResourceRun(run)) {
    tasks.setRetry(run.id, () => recoverResourceRun(run), { settlement: "external" });
  } else {
    tasks.clearRetry(run.id);
  }
}

function syncActiveTask(tasks: ReturnType<typeof useTaskStore>, run: RunObservation) {
  tasks.setStatus(run.id, runActiveStatus(run));
  tasks.setStatusMessage(run.id, runStatusMessage(run));
  syncRunRecovery(tasks, run);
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
  syncRunRecovery(tasks, run);
  const refreshCanvas = debounce(() => refreshRunSpace(run), 400);
  let latestStateVersion = run.stateVersion;
  let syncedReservedOutput = false;
  observeRun(run.id, {
    update: (next) => {
      const stateChanged = next.stateVersion !== latestStateVersion;
      latestStateVersion = next.stateVersion;
      for (const listener of listeners) listener(next);
      if (stateChanged || (!syncedReservedOutput && needsReservedOutputRefresh(next))) {
        if (!stateChanged) syncedReservedOutput = true;
        refreshCanvas();
      }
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
