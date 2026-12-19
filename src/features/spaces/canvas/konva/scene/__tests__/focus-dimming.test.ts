import { describe, expect, it } from "vitest";
import { ref } from "vue";

import type { SpaceRelation } from "../../../../model/relations/relation";
import { resolveSelectionFocusTarget } from "../../../../model/scenes/focus-target";
import { createStructureIndex } from "../../../../model/structure/structure-index";
import { reconcileSpaceViewStructure } from "../../../../session/space-view-session";
import {
  CANVAS_FOCUS_DIMMED_NODE_OPACITY,
  CANVAS_FOCUS_DIMMED_SECTION_OPACITY,
  canvasFocusLitSectionIds,
  canvasFocusNodeOpacity,
  canvasFocusRelationOpacity,
  canvasFocusSectionOpacity,
} from "../focus-dimming";

function edge(sourceId: string, targetId: string): SpaceRelation {
  return {
    id: `${sourceId}-${targetId}`,
    spaceId: "space",
    sourceId,
    targetId,
    kind: "related",
    origin: "asserted",
    rationale: "",
    status: "active",
    actorKind: "human",
    createdAt: 0,
    updatedAt: 0,
  };
}

describe("canvas focus dimming and lifecycle", () => {
  it("keeps everything at full opacity when focus mode is inactive", () => {
    const empty = new Set<string>();
    expect(canvasFocusNodeOpacity("a", empty, empty)).toBe(1);
    expect(
      canvasFocusRelationOpacity(
        { relations: [edge("a", "b")] },
        { focusNodeIds: empty, highlightedNodeIds: empty, selected: false },
      ),
    ).toBe(1);
    expect(canvasFocusSectionOpacity("sec-1", "idle", empty)).toBe(1);
  });

  it("dims unfocused nodes while keeping focused and selected nodes bright", () => {
    const focus = new Set(["a"]);
    const selected = new Set(["b"]);

    expect(canvasFocusNodeOpacity("a", focus, selected)).toBe(1);
    expect(canvasFocusNodeOpacity("b", focus, selected)).toBe(1);
    expect(canvasFocusNodeOpacity("c", focus, selected)).toBe(CANVAS_FOCUS_DIMMED_NODE_OPACITY);
  });

  it("highlights direct edges for a single focused node and internal subgraph edges for multi-node focus", () => {
    const single = new Set(["a"]);
    const empty = new Set<string>();
    expect(
      canvasFocusRelationOpacity(
        { relations: [edge("a", "b")] },
        { focusNodeIds: single, highlightedNodeIds: empty, selected: false },
      ),
    ).toBe(1);
    expect(
      canvasFocusRelationOpacity(
        { relations: [edge("b", "c")] },
        { focusNodeIds: single, highlightedNodeIds: empty, selected: false },
      ),
    ).toBeLessThan(0.25);

    const multi = new Set(["a", "b"]);
    expect(
      canvasFocusRelationOpacity(
        { relations: [edge("a", "b")] },
        { focusNodeIds: multi, highlightedNodeIds: empty, selected: false },
      ),
    ).toBe(1);
    expect(
      canvasFocusRelationOpacity(
        { relations: [edge("a", "c")] },
        { focusNodeIds: multi, highlightedNodeIds: empty, selected: false },
      ),
    ).toBeGreaterThan(0.25);
    expect(
      canvasFocusRelationOpacity(
        { relations: [edge("a", "c")] },
        { focusNodeIds: multi, highlightedNodeIds: empty, selected: false },
      ),
    ).toBeLessThan(1);
    expect(
      canvasFocusRelationOpacity(
        { relations: [edge("c", "d")] },
        { focusNodeIds: multi, highlightedNodeIds: empty, selected: true },
      ),
    ).toBe(1);
  });

  it("dims sections that hold no focused or selected content", () => {
    const index = createStructureIndex([
      { kind: "section", id: "sec-lit", title: "Lit", parentId: null, order: 0, locked: false },
      { kind: "section", id: "sec-dim", title: "Dim", parentId: null, order: 1, locked: false },
      { kind: "content", id: "c-a", nodeId: "a", parentId: "sec-lit", order: 0, locked: false },
      { kind: "content", id: "c-b", nodeId: "b", parentId: "sec-dim", order: 0, locked: false },
    ]);
    const lit = canvasFocusLitSectionIds(new Set(["a"]), new Set(), new Set(), index);

    expect(canvasFocusSectionOpacity("sec-lit", "focused", lit)).toBe(1);
    expect(canvasFocusSectionOpacity("sec-dim", "focused", lit)).toBe(CANVAS_FOCUS_DIMMED_SECTION_OPACITY);
  });

  it("resolves focus targets consistently across isolated cards, connected cards, multi-select, and sections", () => {
    const relations = [edge("a", "b")];
    expect(resolveSelectionFocusTarget({ contentIds: [], relations })).toBeUndefined();
    expect(resolveSelectionFocusTarget({ contentIds: ["isolated"], relations })).toBeUndefined();
    expect(resolveSelectionFocusTarget({ contentIds: ["a"], relations })).toEqual({
      mode: "connections",
      nodeIds: ["a", "b"],
    });
    expect(resolveSelectionFocusTarget({ contentIds: ["a", "isolated"], relations })).toEqual({
      mode: "selection",
      nodeIds: ["a", "isolated"],
    });
    expect(resolveSelectionFocusTarget({ contentIds: ["isolated"], relations, isSection: true })).toEqual({
      mode: "selection",
      nodeIds: ["isolated"],
    });
  });

  it("prunes deleted nodes from canvasFocusIds during structure reconciliation", () => {
    const target = {
      groupScopePath: ref<string[]>([]),
      outlineExpandedIds: ref<string[]>([]),
      canvasFocusIds: ref<string[]>(["kept", "deleted"]),
    };
    reconcileSpaceViewStructure(target, [
      { kind: "content", id: "c-kept", nodeId: "kept", parentId: null, order: 0, locked: false },
    ]);
    expect(target.canvasFocusIds.value).toEqual(["kept"]);

    reconcileSpaceViewStructure(target, []);
    expect(target.canvasFocusIds.value).toEqual([]);
  });
});
