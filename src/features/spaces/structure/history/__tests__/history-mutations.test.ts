import { describe, expect, it } from "vitest";
import { ref } from "vue";

import { createSpaceHistoryState } from "../history-state";
import { createSpaceHistoryMutations } from "../mutation-actions";
import type { SpaceMutationContext } from "../mutation-context";
import { recordSpaceHistory } from "../stack";

function createMutationHarness() {
  const { history } = createSpaceHistoryState();
  const context = {
    activeSpaceId: ref<string | undefined>("space-1"),
    nodes: ref([]),
    relations: ref([]),
    editSnapshot: ref({ editRevision: 0, structure: [], layouts: [], relationStyles: [] }),
    history,
  } as unknown as SpaceMutationContext;
  const mutations = createSpaceHistoryMutations(context);
  return { history, mutations };
}

describe("space history mutations", () => {
  it("does not leak pending mutation leases on repeated setCanvasMutationPending(true) calls", async () => {
    const { history, mutations } = createMutationHarness();
    let undone = false;
    mutations.recordCanvasHistory({
      undo: async () => {
        undone = true;
      },
      redo: async () => {
        undone = false;
      },
    });

    mutations.setCanvasMutationPending(true);
    mutations.setCanvasMutationPending(true);
    expect(history.pendingMutations).toBe(1);

    mutations.setCanvasMutationPending(false);
    expect(history.pendingMutations).toBe(0);

    await mutations.undo();
    expect(undone).toBe(true);
  });

  it("folds compound transactions into one undo entry even when undoStack is full at 100 entries", async () => {
    const { history, mutations } = createMutationHarness();
    for (let i = 0; i < 100; i += 1) {
      recordSpaceHistory(history, { undo: async () => {}, redo: async () => {} });
    }
    expect(history.undoStack).toHaveLength(100);

    const events: string[] = [];
    await mutations.recordHistoryMutation(async () => {
      for (const step of ["a", "b", "c"]) {
        recordSpaceHistory(history, {
          undo: async () => {
            events.push(`undo:${step}`);
          },
          redo: async () => {
            events.push(`redo:${step}`);
          },
        });
      }
    });

    expect(history.undoStack).toHaveLength(100);
    await mutations.undo();
    expect(events).toEqual(["undo:c", "undo:b", "undo:a"]);

    await mutations.redo();
    expect(events).toEqual(["undo:c", "undo:b", "undo:a", "redo:a", "redo:b", "redo:c"]);
  });
});
