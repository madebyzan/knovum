import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAppError } from "../../../../../../foundation/errors/app-error";
import type { LocalResourcesStatus } from "../../../../../../shared/contracts/generated/ai/LocalResourcesStatus";

const mocks = vi.hoisted(() => ({
  loadLocalResourcesStatus: vi.fn<() => Promise<LocalResourcesStatus>>(),
  textEmbeddingReady: vi.fn<(status?: LocalResourcesStatus) => boolean>(),
  indexKnowledgeRetrieval:
    vi.fn<
      (input: {
        spaceId: string;
        nodeIds?: readonly string[] | undefined;
        onProgress: (progress: { indexed: number; total: number }) => void;
      }) => Promise<{ indexed: number; staleNodeIds: string[] }>
    >(),
  logError: vi.fn<(message: string) => Promise<void>>(),
}));

vi.mock("../../../../../../foundation/desktop/logger", () => ({ logDesktopError: mocks.logError }));
vi.mock("../../../../../../foundation/runtime/local-resources", () => ({
  loadLocalResourcesStatus: mocks.loadLocalResourcesStatus,
  textEmbeddingReady: mocks.textEmbeddingReady,
}));
vi.mock("../../../../structure/indexing/retrieval-index", () => ({
  indexKnowledgeRetrieval: mocks.indexKnowledgeRetrieval,
}));

import {
  knowledgeIndexStatus,
  releaseKnowledgeIndex,
  scheduleKnowledgeIndex,
  scheduleSpaceKnowledgeIndex,
  subscribeKnowledgeIndexChanges,
} from "../../../../structure/indexing/index-scheduler";

describe("spaces knowledge index scheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.indexKnowledgeRetrieval.mockReset();
    mocks.indexKnowledgeRetrieval.mockResolvedValue({ indexed: 1, staleNodeIds: [] });
    mocks.loadLocalResourcesStatus.mockReset();
    mocks.textEmbeddingReady.mockReset().mockReturnValue(true);
    mocks.logError.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    releaseKnowledgeIndex("test-space");
    releaseKnowledgeIndex("structured-ai-error");
    vi.useRealTimers();
  });

  it("waits for a pass that already holds the Space instead of counting a failure", async () => {
    mocks.indexKnowledgeRetrieval.mockRejectedValueOnce(
      createAppError("knowledge_indexing_busy", "This space is already being indexed"),
    );

    scheduleKnowledgeIndex("test-space", ["node-1"]);
    await vi.advanceTimersByTimeAsync(5_000);

    // The running pass is already doing this work: it is not an error, and it must not spend one
    // of the attempts reserved for an embedding runtime that is really unusable.
    expect(mocks.logError).not.toHaveBeenCalled();
    expect(knowledgeIndexStatus("test-space")).toBe("indexing");

    await vi.advanceTimersByTimeAsync(5_000);
    expect(mocks.indexKnowledgeRetrieval).toHaveBeenLastCalledWith(
      expect.objectContaining({ spaceId: "test-space", nodeIds: ["node-1"] }),
    );
    expect(knowledgeIndexStatus("test-space")).toBe("ready");
  });

  it("leaves startup indexing unprepared when embedding resources are unavailable", async () => {
    mocks.textEmbeddingReady.mockReturnValue(false);

    scheduleSpaceKnowledgeIndex("test-space");
    await vi.runAllTimersAsync();

    expect(mocks.loadLocalResourcesStatus).toHaveBeenCalledOnce();
    expect(mocks.indexKnowledgeRetrieval).not.toHaveBeenCalled();
    expect(mocks.logError).not.toHaveBeenCalled();
    expect(knowledgeIndexStatus("test-space")).toBe("unprepared");
  });

  it("checks fresh readiness and indexes the entire Space after preparation", async () => {
    mocks.textEmbeddingReady.mockReturnValueOnce(false);
    scheduleSpaceKnowledgeIndex("test-space");
    await vi.runAllTimersAsync();

    scheduleSpaceKnowledgeIndex("test-space");
    await vi.runAllTimersAsync();

    expect(mocks.loadLocalResourcesStatus).toHaveBeenCalledTimes(2);
    expect(mocks.indexKnowledgeRetrieval).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ spaceId: "test-space", nodeIds: undefined }),
    );
    expect(knowledgeIndexStatus("test-space")).toBe("ready");
  });

  it("does not start indexing if the Space closes during the readiness check", async () => {
    let finish!: () => void;
    mocks.loadLocalResourcesStatus.mockImplementationOnce(
      () =>
        new Promise<LocalResourcesStatus>((resolve) => (finish = () => resolve({} as LocalResourcesStatus))),
    );
    scheduleSpaceKnowledgeIndex("test-space");
    await vi.advanceTimersByTimeAsync(5_000);
    releaseKnowledgeIndex("test-space");
    finish();
    await vi.runAllTimersAsync();

    expect(mocks.indexKnowledgeRetrieval).not.toHaveBeenCalled();
    expect(knowledgeIndexStatus("test-space")).toBe("idle");
  });

  it("reports readiness inspection failures instead of treating them as unprepared", async () => {
    mocks.loadLocalResourcesStatus.mockRejectedValueOnce(new Error("Unable to inspect resources"));
    scheduleSpaceKnowledgeIndex("test-space");
    await vi.advanceTimersByTimeAsync(5_000);

    expect(mocks.indexKnowledgeRetrieval).not.toHaveBeenCalled();
    expect(mocks.logError).toHaveBeenCalledOnce();
    expect(knowledgeIndexStatus("test-space")).toBe("unavailable");
  });

  it("logs structured AI errors instead of object stringification", async () => {
    mocks.indexKnowledgeRetrieval.mockRejectedValue({
      code: "provider_request_failed",
      message: "Embedding provider request failed",
    });

    scheduleKnowledgeIndex("structured-ai-error", ["node-1"]);
    await vi.runAllTimersAsync();

    expect(mocks.logError).toHaveBeenCalledWith(
      "Knowledge semantic indexing failed: [provider_request_failed] Embedding provider request failed",
    );
    expect(knowledgeIndexStatus("structured-ai-error")).toBe("unavailable");
  });

  it("retains the scope of a failed attempt and retries it with a growing delay", async () => {
    mocks.indexKnowledgeRetrieval.mockRejectedValueOnce(new Error("deadline_exceeded"));

    scheduleKnowledgeIndex("test-space", ["node-1"]);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(mocks.indexKnowledgeRetrieval).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ spaceId: "test-space", nodeIds: ["node-1"] }),
    );
    expect(knowledgeIndexStatus("test-space")).toBe("unavailable");

    // The retry waits; indexing shares one worker and must not spin on a failing dependency.
    await vi.advanceTimersByTimeAsync(4_999);
    expect(mocks.indexKnowledgeRetrieval).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.indexKnowledgeRetrieval).toHaveBeenLastCalledWith(
      expect.objectContaining({ spaceId: "test-space", nodeIds: ["node-1"] }),
    );
    expect(knowledgeIndexStatus("test-space")).toBe("ready");
  });

  it("backs off further for every consecutive failure and recovers immediately on success", async () => {
    mocks.indexKnowledgeRetrieval.mockRejectedValue(new Error("deadline_exceeded"));

    scheduleSpaceKnowledgeIndex("test-space");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(mocks.indexKnowledgeRetrieval).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(5_000);
    expect(mocks.indexKnowledgeRetrieval).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(mocks.indexKnowledgeRetrieval).toHaveBeenCalledTimes(2);

    mocks.indexKnowledgeRetrieval.mockResolvedValue({ indexed: 1, staleNodeIds: [] });
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.indexKnowledgeRetrieval).toHaveBeenCalledTimes(3);
    // The whole-Space scope survived both failures, so the successful attempt still covers it.
    expect(mocks.indexKnowledgeRetrieval).toHaveBeenLastCalledWith(
      expect.objectContaining({ spaceId: "test-space", nodeIds: undefined }),
    );
    expect(knowledgeIndexStatus("test-space")).toBe("ready");
  });

  it("notifies index change subscribers only when chunks were actually indexed", async () => {
    const onChange = vi.fn<() => void>();
    const unsubscribe = subscribeKnowledgeIndexChanges("test-space", onChange);

    mocks.indexKnowledgeRetrieval.mockResolvedValueOnce({ indexed: 0, staleNodeIds: [] });
    scheduleSpaceKnowledgeIndex("test-space");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(knowledgeIndexStatus("test-space")).toBe("ready");
    expect(onChange).not.toHaveBeenCalled();

    mocks.indexKnowledgeRetrieval.mockResolvedValueOnce({ indexed: 3, staleNodeIds: [] });
    scheduleKnowledgeIndex("test-space", ["node-1"]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onChange).toHaveBeenCalledOnce();

    unsubscribe();
  });
});
