import { describe, expect, it } from "vitest";

import {
  derivedOutputCounts,
  internalLineageRelationIds,
  lineageRelationIds,
} from "../canvas/konva/scene/relation-lineage";
import type { SpaceRelation } from "../model/relations/relation";

function relation(
  id: string,
  sourceId: string,
  targetId: string,
  kind: SpaceRelation["kind"],
): SpaceRelation {
  return {
    id,
    spaceId: "space",
    sourceId,
    targetId,
    kind,
    origin: "asserted",
    rationale: "",
    status: "active",
    actorKind: "system",
    createdAt: 0,
    updatedAt: 0,
  };
}

// photo ← cutout ← subtitled, photo ← variant; the note only discusses the cutout.
const RELATIONS = [
  relation("cutout-of-photo", "cutout", "photo", "derives-from"),
  relation("subtitled-of-cutout", "subtitled", "cutout", "derives-from"),
  relation("variant-of-photo", "variant", "photo", "derives-from"),
  relation("note-on-cutout", "note", "cutout", "supports"),
];

describe("relation lineage", () => {
  it("reveals only a node's direct sources and direct derived outputs", () => {
    expect(lineageRelationIds(RELATIONS, ["cutout"])).toEqual(
      new Set(["cutout-of-photo", "subtitled-of-cutout"]),
    );
  });

  it("excludes grandparents and siblings when selecting a derived leaf", () => {
    expect(lineageRelationIds(RELATIONS, ["subtitled"])).toEqual(new Set(["subtitled-of-cutout"]));
  });

  it("reveals only direct outputs of an origin, matching its derived-output badge count", () => {
    expect(lineageRelationIds(RELATIONS, ["photo"])).toEqual(
      new Set(["cutout-of-photo", "variant-of-photo"]),
    );
  });

  it("unions direct lineage across all selected nodes", () => {
    expect(lineageRelationIds(RELATIONS, ["subtitled", "photo"])).toEqual(
      new Set(["subtitled-of-cutout", "cutout-of-photo", "variant-of-photo"]),
    );
  });

  it("explains nothing for empty selections or content outside any derivation", () => {
    expect(lineageRelationIds(RELATIONS, [])).toEqual(new Set());
    expect(lineageRelationIds(RELATIONS, ["note"])).toEqual(new Set());
  });

  it("handles direct cycles cleanly", () => {
    const cycle = [
      relation("a-of-b", "a", "b", "derives-from"),
      relation("b-of-a", "b", "a", "derives-from"),
    ];

    expect(lineageRelationIds(cycle, ["a"])).toEqual(new Set(["a-of-b", "b-of-a"]));
  });

  it("reveals internal lineage edges linking nodes inside a focused subgraph", () => {
    expect(internalLineageRelationIds(RELATIONS, ["photo", "cutout"])).toEqual(new Set(["cutout-of-photo"]));
    expect(internalLineageRelationIds(RELATIONS, ["cutout"])).toEqual(new Set());
  });

  it("counts the distinct outputs derived directly from each node", () => {
    expect(derivedOutputCounts(RELATIONS)).toEqual(
      new Map([
        ["photo", 2],
        ["cutout", 1],
      ]),
    );
  });

  it("reveals auto-synced wikilink references on demand without counting them as derived outputs", () => {
    const wikilink: SpaceRelation = {
      ...relation("memo-links-note", "memo", "note", "reference"),
      origin: "wikilink",
    };
    const manualRef = relation("manual-ref", "memo", "photo", "reference");

    expect(lineageRelationIds([wikilink, manualRef], ["memo"])).toEqual(new Set(["memo-links-note"]));
    expect(internalLineageRelationIds([wikilink, manualRef], ["memo", "note"])).toEqual(
      new Set(["memo-links-note"]),
    );
    expect(derivedOutputCounts([wikilink, manualRef])).toEqual(new Map());
  });
});
