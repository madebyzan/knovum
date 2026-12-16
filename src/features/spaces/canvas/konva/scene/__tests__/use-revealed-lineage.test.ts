import { describe, expect, it } from "vitest";
import { shallowRef } from "vue";

import type { SpaceRelation } from "../../../../model/relations/relation";
import { createStructureIndex } from "../../../../model/structure/structure-index";
import { useRevealedLineage } from "../use-revealed-lineage";

function lineageEdge(id: string, sourceId: string, targetId: string): SpaceRelation {
  return {
    id,
    spaceId: "space",
    sourceId,
    targetId,
    kind: "derives-from",
    origin: "asserted",
    rationale: "",
    status: "active",
    actorKind: "system",
    createdAt: 0,
    updatedAt: 0,
  };
}

const RELATIONS = [
  lineageEdge("cutout-of-photo", "cutout", "photo"),
  lineageEdge("subtitled-of-cutout", "subtitled", "cutout"),
  lineageEdge("variant-of-photo", "variant", "photo"),
];

describe("useRevealedLineage", () => {
  it("reveals direct lineage when a single content node is selected and hides it on multi-select", () => {
    const nodeIds = shallowRef(new Set<string>(["cutout"]));
    const structureNodeIds = shallowRef(new Set<string>());
    const focusNodeIds = shallowRef<string[]>([]);
    const index = createStructureIndex([
      { kind: "content", id: "c-photo", nodeId: "photo", parentId: null, order: 0, locked: false },
      { kind: "content", id: "c-cutout", nodeId: "cutout", parentId: null, order: 1, locked: false },
      { kind: "content", id: "c-subtitled", nodeId: "subtitled", parentId: null, order: 2, locked: false },
    ]);

    const revealed = useRevealedLineage({
      relations: () => RELATIONS,
      focusNodeIds: () => focusNodeIds.value,
      nodeIds,
      structureNodeIds,
      structureIndex: index,
    });

    expect(revealed.value).toEqual(new Set(["cutout-of-photo", "subtitled-of-cutout"]));

    nodeIds.value = new Set(["cutout", "photo"]);
    expect(revealed.value).toEqual(new Set());
  });

  it("hides selection lineage for multi-node groups while keeping multi-node focus lineage", () => {
    const nodeIds = shallowRef(new Set<string>());
    const structureNodeIds = shallowRef(new Set<string>(["group-multi"]));
    const focusNodeIds = shallowRef<string[]>([]);
    const index = createStructureIndex([
      { kind: "group", id: "group-multi", title: "Pair", parentId: null, order: 0, locked: false },
      { kind: "group", id: "group-solo", title: "Solo", parentId: null, order: 1, locked: false },
      { kind: "content", id: "c-photo", nodeId: "photo", parentId: "group-multi", order: 0, locked: false },
      { kind: "content", id: "c-cutout", nodeId: "cutout", parentId: "group-multi", order: 1, locked: false },
      {
        kind: "content",
        id: "c-variant",
        nodeId: "variant",
        parentId: "group-solo",
        order: 0,
        locked: false,
      },
    ]);

    const revealed = useRevealedLineage({
      relations: () => RELATIONS,
      focusNodeIds: () => focusNodeIds.value,
      nodeIds,
      structureNodeIds,
      structureIndex: index,
    });

    expect(revealed.value).toEqual(new Set());

    structureNodeIds.value = new Set(["group-solo"]);
    expect(revealed.value).toEqual(new Set(["variant-of-photo"]));

    structureNodeIds.value = new Set(["group-multi"]);
    focusNodeIds.value = ["photo", "cutout"];
    expect(revealed.value).toEqual(new Set(["cutout-of-photo"]));
  });
});
