import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ObservedTask } from "../task-observation";
import { useTaskStore } from "../task-store";

function makeObserved(
  id: string,
  status: "failed" | "queued",
  singleHandlers: {
    retry?: () => Promise<void>;
    cancel?: () => Promise<void>;
    dismiss?: () => Promise<void>;
  },
): ObservedTask {
  return {
    task: {
      id,
      title: "Visual analysis",
      status,
      startedAt: 1,
      scope: { kind: "space", id: "space-1", label: "POSE & CHARACTER" },
    },
    ...singleHandlers,
  };
}

describe("observed task batch handlers", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("dispatches retryAll, cancelAll, and dismissAll through single producer batch calls", async () => {
    const store = useTaskStore();
    const retrySingle = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const cancelSingle = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const dismissSingle = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const retryBatch = vi.fn<(ids: readonly string[]) => Promise<void>>().mockResolvedValue(undefined);
    const cancelBatch = vi.fn<(ids: readonly string[]) => Promise<void>>().mockResolvedValue(undefined);
    const dismissBatch = vi.fn<(ids: readonly string[]) => Promise<void>>().mockResolvedValue(undefined);

    store.reconcileObserved(
      "spaces-enrichment",
      [
        makeObserved("fail-1", "failed", { retry: retrySingle, dismiss: dismissSingle }),
        makeObserved("fail-2", "failed", { retry: retrySingle, dismiss: dismissSingle }),
        makeObserved("queue-1", "queued", { cancel: cancelSingle }),
        makeObserved("queue-2", "queued", { cancel: cancelSingle }),
      ],
      { retryBatch, cancelBatch, dismissBatch },
    );

    await store.retryAll(["fail-1", "fail-2"]);
    expect(retryBatch).toHaveBeenCalledOnce();
    expect(retryBatch).toHaveBeenCalledWith(expect.arrayContaining(["fail-1", "fail-2"]));
    expect(retrySingle).not.toHaveBeenCalled();

    await store.cancelAll(["queue-1", "queue-2"]);
    expect(cancelBatch).toHaveBeenCalledOnce();
    expect(cancelBatch).toHaveBeenCalledWith(expect.arrayContaining(["queue-1", "queue-2"]));
    expect(cancelSingle).not.toHaveBeenCalled();

    await store.dismissAll(["fail-1", "fail-2"]);
    expect(dismissBatch).toHaveBeenCalledOnce();
    expect(dismissBatch).toHaveBeenCalledWith(expect.arrayContaining(["fail-1", "fail-2"]));
    expect(dismissSingle).not.toHaveBeenCalled();
  });

  it("reconciles additions and removals cleanly for large observed queues", () => {
    const store = useTaskStore();
    const initial = Array.from({ length: 1_569 }, (_, index) => makeObserved(`job-${index}`, "failed", {}));
    store.reconcileObserved("spaces-enrichment", initial);
    expect(store.tasks).toHaveLength(1_569);

    store.reconcileObserved("spaces-enrichment", initial.slice(0, 3));
    expect(store.tasks).toHaveLength(3);
  });
});
