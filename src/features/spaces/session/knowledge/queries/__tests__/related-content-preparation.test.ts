import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, shallowRef, type EffectScope } from "vue";

const mocks = vi.hoisted(() => ({
  invalidateQueries: vi.fn<() => Promise<void>>(),
  prepareTextEmbedding: vi.fn<(title: string) => Promise<boolean>>(),
  scheduleSpaceKnowledgeIndex: vi.fn<(spaceId: string) => void>(),
  statusListeners: new Map<string, Set<(status: string) => void>>(),
  changeListeners: new Map<string, Set<() => void>>(),
  queryData: { value: { state: "ready", matches: [] } as { state: string; matches: unknown[] } | undefined },
  toastError: vi.fn<(message: string) => void>(),
}));

vi.mock("@tanstack/vue-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
  useQuery: () => ({ data: mocks.queryData }),
}));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../../../../../../shared/ui/toast", () => ({ toast: { error: mocks.toastError } }));
vi.mock("../../indexing/prepare-text-embedding", () => ({
  prepareTextEmbedding: mocks.prepareTextEmbedding,
}));
vi.mock("../../../../structure/indexing/index-scheduler", () => ({
  scheduleSpaceKnowledgeIndex: mocks.scheduleSpaceKnowledgeIndex,
  subscribeKnowledgeIndexStatus: (spaceId: string, listener: (status: string) => void) => {
    const set = mocks.statusListeners.get(spaceId) ?? new Set();
    set.add(listener);
    mocks.statusListeners.set(spaceId, set);
    return () => set.delete(listener);
  },
  subscribeKnowledgeIndexChanges: (spaceId: string, listener: () => void) => {
    const set = mocks.changeListeners.get(spaceId) ?? new Set();
    set.add(listener);
    mocks.changeListeners.set(spaceId, set);
    return () => set.delete(listener);
  },
}));

import { useRelatedContent } from "../use-related-content";

let scope: EffectScope;

describe("related content resource preparation", () => {
  beforeEach(() => {
    scope = effectScope();
    vi.clearAllMocks();
    mocks.statusListeners.clear();
    mocks.changeListeners.clear();
    mocks.queryData.value = { state: "ready", matches: [] };
    mocks.prepareTextEmbedding.mockResolvedValue(true);
  });
  afterEach(() => scope.stop());

  it("prepares embedding resources before scheduling a full Space index", async () => {
    let finish!: (prepared: boolean) => void;
    mocks.prepareTextEmbedding.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const related = scope.run(() => useRelatedContent("space-1", "node-1"))!;

    const pending = related.prepare();
    expect(related.preparing.value).toBe(true);
    expect(mocks.prepareTextEmbedding).toHaveBeenCalledWith("spaces.search.semantic.preparing");
    expect(mocks.scheduleSpaceKnowledgeIndex).not.toHaveBeenCalled();
    await related.prepare();
    expect(mocks.prepareTextEmbedding).toHaveBeenCalledOnce();
    finish(true);
    await pending;

    expect(mocks.scheduleSpaceKnowledgeIndex).toHaveBeenCalledExactlyOnceWith("space-1");
    expect(related.preparing.value).toBe(false);
  });

  it("does not schedule an index when the active Space changes during preparation", async () => {
    const spaceId = shallowRef("space-1");
    const related = scope.run(() => useRelatedContent(spaceId, "node-1"))!;
    const pending = related.prepare();
    spaceId.value = "space-2";
    await pending;

    expect(mocks.scheduleSpaceKnowledgeIndex).not.toHaveBeenCalled();
    expect(related.preparing.value).toBe(false);
  });

  it("stays quiet without scheduling an index when nothing was prepared", async () => {
    mocks.prepareTextEmbedding.mockResolvedValue(false);
    const related = scope.run(() => useRelatedContent("space-1", "node-1"))!;
    await related.prepare();

    expect(mocks.scheduleSpaceKnowledgeIndex).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(related.preparing.value).toBe(false);
  });

  it("shows preparation failures and permits a later retry", async () => {
    mocks.prepareTextEmbedding.mockRejectedValueOnce(new Error("Download failed"));
    const related = scope.run(() => useRelatedContent("space-1", "node-1"))!;
    await related.prepare();

    expect(mocks.toastError).toHaveBeenCalledWith("Download failed");
    expect(mocks.scheduleSpaceKnowledgeIndex).not.toHaveBeenCalled();
    expect(related.preparing.value).toBe(false);
    await related.prepare();
    expect(mocks.scheduleSpaceKnowledgeIndex).toHaveBeenCalledExactlyOnceWith("space-1");
  });

  it("does not invalidate cached related results on no-op ready status transitions, only on real index changes", () => {
    scope.run(() => useRelatedContent("space-1", "node-1"));
    for (const listener of mocks.statusListeners.get("space-1") ?? []) listener("ready");
    expect(mocks.invalidateQueries).not.toHaveBeenCalled();

    for (const listener of mocks.changeListeners.get("space-1") ?? []) listener();
    expect(mocks.invalidateQueries).toHaveBeenCalledOnce();
  });

  it("recovers from an unindexed result once the Space index reports ready", () => {
    mocks.queryData.value = { state: "unindexed", matches: [] };
    scope.run(() => useRelatedContent("space-1", "node-1"));
    for (const listener of mocks.statusListeners.get("space-1") ?? []) listener("ready");
    expect(mocks.invalidateQueries).toHaveBeenCalledOnce();
  });
});
