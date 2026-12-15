import { describe, expect, it, vi } from "vitest";
import { effectScope, ref, shallowRef } from "vue";

import type { SpaceRelation } from "../../../model/relations/relation";
import { createSpaceNotePayload } from "../../../model/tiptap-content";
import { createSpaceCanvasTab } from "../../../session/workbench-tab";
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
    exchangeRelations: [] as readonly SpaceRelation[],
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
      createSpaceCanvasTab("space-1"),
      createSpaceCanvasTab("space-2"),
      createSpaceCanvasTab("space-3"),
      createSpaceCanvasTab("space-4"),
      createSpaceCanvasTab("space-5"),
    ]);
    const live = shallowRef(makeSnapshot("space-1", "node-1"));
    const firstSceneInput = live.value.sceneInput;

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

      // Returning to a warm space keeps stable DOM order and reuses sceneInput/wikiLink/focus refs
      // even when derived maps and arrays are freshly allocated wrappers.
      const firstFocusIds = live.value.focusNodeIds;
      const firstWikiLinks = pool.slots.value[0]!.wikiLinkSnapshot;
      live.value = {
        ...makeSnapshot("space-1", "node-1"),
        sceneInput: {
          ...firstSceneInput,
          relations: [...firstSceneInput.relations],
          sourceUpdateCounts: new Map(firstSceneInput.sourceUpdateCounts),
        },
        exchangeRelations: pool.slots.value[0]!.exchangeRelations,
        focusNodeIds: [],
        groupScopePath: [],
      };
      activeSpaceId.value = "space-1";
      expect(pool.slots.value.map((s) => [s.spaceId, s.active])).toEqual([
        ["space-1", true],
        ["space-2", false],
      ]);
      expect(pool.slots.value[0]!.sceneInput).toBe(firstSceneInput);
      expect(pool.slots.value[0]!.wikiLinkSnapshot).toBe(firstWikiLinks);
      expect(pool.slots.value[0]!.focusNodeIds).toEqual(firstFocusIds);

      // Keep up to MAX_MOUNTED_CANVAS_SURFACES (3) slots and evict LRU space-2 when space-4 mounts.
      const frozenSpace2 = pool.slots.value[1]!;
      live.value = makeSnapshot("space-3", "node-3");
      activeSpaceId.value = "space-3";
      expect(pool.slots.value.map((s) => s.spaceId)).toEqual(["space-1", "space-2", "space-3"]);
      expect(pool.slots.value[1]).toBe(frozenSpace2);

      live.value = makeSnapshot("space-4", "node-4");
      activeSpaceId.value = "space-4";

      expect(pool.slots.value).toHaveLength(MAX_MOUNTED_CANVAS_SURFACES);
      expect(pool.slots.value.map((s) => s.spaceId)).toEqual(["space-1", "space-3", "space-4"]);

      // Closing space-1 and space-3 tabs evicts their retained slots immediately.
      openTabs.value = [createSpaceCanvasTab("space-4")];
      expect(pool.slots.value.map((s) => s.spaceId)).toEqual(["space-4"]);
    } finally {
      scope.stop();
    }
  });

  it("defers only cold unmounted mounts while activating warm mounted slots synchronously on Frame 0", () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callbacks.push(callback);
      return callbacks.length;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const activeSpaceId = shallowRef("space-1");
    const openTabs = ref([createSpaceCanvasTab("space-1"), createSpaceCanvasTab("space-2")]);
    const live = shallowRef(makeSnapshot("space-1", "node-1"));

    const scope = effectScope();
    const pool = scope.run(() =>
      useCanvasSurfacePool({
        activeSpaceId: () => activeSpaceId.value,
        deferSwitchFrame: true,
        openTabs: () => openTabs.value,
        liveSnapshot: () => live.value,
      }),
    )!;

    try {
      expect(pool.switching.value).toBe(false);

      // Cold switch to unmounted space-2 yields 1 frame so tab chrome paints immediately.
      live.value = makeSnapshot("space-2", "node-2");
      activeSpaceId.value = "space-2";
      expect(pool.switching.value).toBe(true);
      expect(callbacks).toHaveLength(1);
      callbacks.shift()!(16);
      expect(pool.switching.value).toBe(false);
      expect(pool.slots.value.map((s) => [s.spaceId, s.active])).toEqual([
        ["space-1", false],
        ["space-2", true],
      ]);

      // Returning to warm mounted space-1 activates synchronously on Frame 0 with zero blank frames.
      live.value = makeSnapshot("space-1", "node-1");
      activeSpaceId.value = "space-1";
      expect(pool.switching.value).toBe(false);
      expect(callbacks).toHaveLength(0);
      expect(pool.slots.value.map((s) => [s.spaceId, s.active])).toEqual([
        ["space-1", true],
        ["space-2", false],
      ]);
    } finally {
      scope.stop();
      vi.unstubAllGlobals();
    }
  });
});
