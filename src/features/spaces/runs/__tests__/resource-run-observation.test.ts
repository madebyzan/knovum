import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTaskStore } from "../../../../foundation/tasks/task-store";
import type { RunObservation } from "../../../../shared/contracts/generated/spaces/RunObservation";

const harness = vi.hoisted(() => ({
  observer: null as null | {
    update(run: RunObservation): void;
    error(cause: unknown): void;
    finished(): void;
  },
  cancelRun: vi.fn<(action: string, runId: string) => Promise<void>>(() => Promise.resolve()),
  refreshActiveSpace: vi.fn<() => Promise<void>>(() => Promise.resolve()),
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));

vi.mock("../../../../foundation/ipc/invoke-command", () => ({ invokeCommand: harness.invoke }));
vi.mock("../run-observation", () => ({
  observeRun: (_runId: string, observer: NonNullable<typeof harness.observer>) => {
    harness.observer = observer;
  },
}));
vi.mock("../run-control", () => ({ requestRunControl: harness.cancelRun }));
vi.mock("../run-failure", () => ({ loadLatestRunFailure: vi.fn<() => Promise<undefined>>() }));
vi.mock("../../session/space-store", () => ({
  useSpaceStore: () => ({
    activeSpaceId: "space-1",
    spaces: [{ id: "space-1", title: "Harry Potter" }],
    openSpace: vi.fn<() => Promise<void>>(),
    refreshActiveSpace: harness.refreshActiveSpace,
  }),
}));

import { observeResourceRun } from "../resource-run-observation";
import { runOutputNodeId } from "../run-output";

function makeRun(overrides: Partial<RunObservation> = {}): RunObservation {
  return {
    id: "run-1",
    scope: { kind: "space", spaceId: "space-1" },
    parentRunId: null,
    retryOfRunId: null,
    forkOfRunId: null,
    kind: "action",
    state: "running",
    stateVersion: 1,
    waitReason: null,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    stepAttempts: 1,
    expandedSteps: 0,
    outputBytes: 0,
    createdAt: 100,
    updatedAt: 100,
    completedAt: null,
    ...overrides,
  };
}

describe("observeResourceRun", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    harness.observer = null;
    harness.cancelRun.mockClear();
    harness.refreshActiveSpace.mockClear();
    harness.invoke.mockReset();
  });

  afterEach(() => {
    harness.observer?.finished();
  });

  it("binds space action runs to their canvas output node and cancels through run control", async () => {
    const tasks = useTaskStore();
    observeResourceRun(makeRun(), "Generate image");

    const task = tasks.tasks.find((item) => item.id === "run-1");
    expect(task).toBeDefined();
    expect(task!.subject).toEqual({
      kind: "node",
      id: runOutputNodeId("run-1"),
      label: "Generate image",
    });
    expect(task!.cancellable).toBe(true);
    expect(task!.statusMessage).toBeUndefined();

    await tasks.cancel("run-1");
    expect(harness.cancelRun).toHaveBeenCalledWith("cancel", "run-1");
  });

  it("projects localized stages, live Desktop Agent activity, and numeric progress", () => {
    const tasks = useTaskStore();
    observeResourceRun(makeRun(), "Generate image");
    const task = tasks.tasks.find((item) => item.id === "run-1")!;
    const observer = harness.observer!;

    observer.update(makeRun({ stateVersion: 1, activity: { kind: "stage", stage: "generatingImage" } }));
    expect(task.statusMessage).toBe("Generating explanatory image…");
    expect(task.progress).toBeUndefined();

    observer.update(
      makeRun({ stateVersion: 1, activity: { kind: "message", message: "Running image skill" } }),
    );
    expect(task.statusMessage).toBe("Running image skill");

    observer.update(
      makeRun({
        stateVersion: 1,
        activity: { kind: "stage", stage: "renderingSubtitles", progress: 42 },
      }),
    );
    expect(task.statusMessage).toBe("Rendering subtitles into the video…");
    expect(task.progress).toBe(42);
    expect(harness.refreshActiveSpace).not.toHaveBeenCalled();
  });

  it("does not bind non-action workflow runs to a canvas node subject", () => {
    const tasks = useTaskStore();
    observeResourceRun(makeRun({ id: "wf-1", kind: "workflow" }), "Speech");
    const task = tasks.tasks.find((item) => item.id === "wf-1");
    expect(task?.subject).toBeUndefined();
    expect(task?.scope).toEqual({ kind: "space", id: "space-1", label: "Harry Potter" });
  });

  it("maps waiting and queued runs to non-spinning task statuses, offers retry for interrupted runs, and settles cancellation cleanly", async () => {
    const tasks = useTaskStore();
    observeResourceRun(
      makeRun({ id: "wait-1", state: "waiting", waitReason: "external_reconciliation" }),
      "Resource task",
    );
    const task = tasks.tasks.find((item) => item.id === "wait-1")!;
    expect(task.status).toBe("attention");
    expect(task.statusMessage).toBe("Execution interrupted — retry or cancel");
    expect(task.durable).toBe(true);
    expect(task.cancellable).toBe(true);
    expect(task.retryable).toBe(true);

    harness.invoke
      .mockResolvedValueOnce([
        { id: "step-1", state: "blocked", waitReason: "external_reconciliation", stateVersion: 4 },
      ])
      .mockResolvedValueOnce(undefined);
    await tasks.retry("wait-1");
    expect(harness.invoke).toHaveBeenNthCalledWith(1, "plugin:spaces|list_run_steps", { runId: "wait-1" });
    expect(harness.invoke).toHaveBeenNthCalledWith(2, "plugin:spaces|reconcile_run_step", {
      stepId: "step-1",
      expectedVersion: 4,
      decision: "retry",
    });

    harness.observer!.update(makeRun({ id: "wait-1", state: "queued", stateVersion: 2 }));
    expect(task.status).toBe("queued");
    expect(task.retryable).toBe(false);

    harness.observer!.update(
      makeRun({ id: "wait-1", state: "cancelled", stateVersion: 3, completedAt: 200 }),
    );
    expect(task.status).toBe("cancelled");
    expect(task.durable).toBe(false);
    expect(task.cancellable).toBe(false);
  });
});
