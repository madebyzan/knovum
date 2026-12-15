import { describe, expect, it } from "vitest";
import { effectScope, ref, shallowRef } from "vue";

import { createSpaceNotePayload } from "../../../model/tiptap-content";
import { createSpaceNode } from "../../core/node";
import { MAX_MOUNTED_CANVAS_SURFACES, useCanvasSurfacePool } from "../presentation/use-canvas-surface-pool";

function makeSnapshot(spaceId: string, nodeId: string) {
  const node = createSpaceNode(createSpaceNotePayload(nodeId), { x: 0, y: 0 }, nodeId);
  return {
    spaceId,
    sceneInput: {
      editSnapshot: { editRevision: 1, structure: [], layouts: [], relationStyles: [] },
      nodes: [node],
      relations: [],
      sourceUpdateCounts: new Map<string, number>(),
    },
    exchangeRelations: [],
    focusNodeIds: [],
    groupScopePath: [],
    backgroundPattern: "dots" as const,
    persistence: "persisted" as const,
    hasCanvasObjects: true,
    initialViewState: null,
    wikiLinkSnapshot: {
      nodeById: new Map([[node.id, node]]),
      uniqueNodeByTitleNorm: new Map([[nodeId, node]]),
      resolvedTitleSet: new Set([nodeId]),
    },
  };
}

describe("canvas surface LRU pool", () => {
  it("retains up to MAX_MOUNTED_CANVAS_SURFACES with frozen snapshots for inactive spaces", () => {
    const activeSpaceId = shallowRef("space-1");
    const openTabs = ref([
      { spaceId: "space-1" },
      { spaceId: "space-2" },
      { spaceId: "space-3" },
      { spaceId: "space-4" },
    ]);
    const live = shallowRef(makeSnapshot("space-1", "node-1"));

    const scope = effectScope();
    const pool = scope.run(() =>
      useCanvasSurfacePool({
        activeSpaceId: () => activeSpaceId.value,
        openTabs: () => openTabs.value,
        liveSnapshot: () => live.value,
      }),
    )!;

    try {
      expect(pool.slots.value.map((s) => [s.spaceId, s.active])).toEqual([["space-1", true]]);

      // Switch to space-2: space-1 stays mounted with its frozen snapshot.
      live.value = makeSnapshot("space-2", "node-2");
      activeSpaceId.value = "space-2";
      expect(pool.slots.value.map((s) => [s.spaceId, s.active])).toEqual([
        ["space-1", false],
        ["space-2", true],
      ]);
      expect(pool.slots.value[0]!.sceneInput.nodes[0]!.id).toBe("node-1");
      expect(pool.slots.value[1]!.sceneInput.nodes[0]!.id).toBe("node-2");

      // Switch to space-3 and space-4: evicts LRU space-1 once exceeding cap.
      live.value = makeSnapshot("space-3", "node-3");
      activeSpaceId.value = "space-3";
      live.value = makeSnapshot("space-4", "node-4");
      activeSpaceId.value = "space-4";

      expect(pool.slots.value).toHaveLength(MAX_MOUNTED_CANVAS_SURFACES);
      expect(pool.slots.value.map((s) => s.spaceId)).toEqual(["space-2", "space-3", "space-4"]);

      // Closing space-2's tab evicts its retained slot immediately.
      openTabs.value = [{ spaceId: "space-3" }, { spaceId: "space-4" }];
      expect(pool.slots.value.map((s) => s.spaceId)).toEqual(["space-3", "space-4"]);
    } finally {
      scope.stop();
    }
  });
});
