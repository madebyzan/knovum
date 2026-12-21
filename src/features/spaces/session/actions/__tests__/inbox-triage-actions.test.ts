import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KnowledgeMatchResponse } from "../../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import type { InboxTriageSuggestion } from "../../../model/inbox-triage/triage-suggestions";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import type { useSpaceStore } from "../../space-store";
import { applyInboxTriageBatch, loadInboxTriageSuggestions } from "../inbox-triage-actions";

const mocks = vi.hoisted(() => ({
  loadDestinations: vi.fn<() => Promise<QuickCaptureDestination[]>>(),
  matchKnowledge: vi.fn<() => Promise<KnowledgeMatchResponse>>(),
  createRelation: vi.fn<() => Promise<void>>(),
}));

vi.mock("../../../structure/inbox-triage-operations", () => ({
  loadInboxTriageDestinations: mocks.loadDestinations,
  matchInboxTriageKnowledge: mocks.matchKnowledge,
}));
vi.mock("../../../structure/relations/relation-operations", () => ({
  createRelation: mocks.createRelation,
}));

type SpaceStore = ReturnType<typeof useSpaceStore>;

function makeStore(options: {
  nodes?: SpaceCanvasNode[];
  structure?: SpaceEditSnapshot["structure"];
  moveStructureNodes?: SpaceStore["moveStructureNodes"];
}): SpaceStore {
  return {
    activeSpaceId: "inbox",
    nodes: options.nodes ?? [],
    editSnapshot: {
      editRevision: 1,
      structure: options.structure ?? [],
      bounds: {},
    },
    moveStructureNodes:
      options.moveStructureNodes ?? vi.fn<SpaceStore["moveStructureNodes"]>().mockResolvedValue([]),
  } as unknown as SpaceStore;
}

function makeSuggestion(overrides: Partial<InboxTriageSuggestion>): InboxTriageSuggestion {
  return {
    nodeId: "node-1",
    nodeTitle: "Voice note",
    nodeKind: "markdown",
    targetSpaceId: "space-a",
    targetSpaceTitle: "Space A",
    confidenceScore: 0.9,
    attachRelation: false,
    selected: true,
    ...overrides,
  };
}

describe("inbox-triage actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createRelation.mockResolvedValue(undefined);
  });

  it("maps content nodeId to structureNodeId and serializes grouped transfers per target Space", async () => {
    let activeTransfers = 0;
    let maxConcurrentTransfers = 0;
    const calls: Array<{ ids: readonly string[]; targetSpaceId: string }> = [];

    const moveStructureNodes = vi.fn<SpaceStore["moveStructureNodes"]>(
      async (ids: readonly string[], targetSpaceId: string) => {
        activeTransfers += 1;
        maxConcurrentTransfers = Math.max(maxConcurrentTransfers, activeTransfers);
        calls.push({ ids: [...ids], targetSpaceId });
        await new Promise((resolve) => setTimeout(resolve, 10));
        activeTransfers -= 1;
        return [...ids];
      },
    );

    const store = makeStore({
      structure: [
        { id: "struct-1", kind: "content", nodeId: "node-1", parentId: null, order: 0, locked: false },
        { id: "struct-2", kind: "content", nodeId: "node-2", parentId: null, order: 1, locked: false },
        { id: "struct-3", kind: "content", nodeId: "node-3", parentId: null, order: 2, locked: false },
      ],
      moveStructureNodes,
    });

    const outcome = await applyInboxTriageBatch(store, [
      makeSuggestion({
        nodeId: "node-1",
        targetSpaceId: "space-a",
        attachRelation: true,
        candidateRelation: {
          targetNodeId: "claim-1",
          targetTitle: "Existing claim",
          objectTypeId: "sys:claim",
          relationKind: "supports",
        },
      }),
      makeSuggestion({ nodeId: "node-2", targetSpaceId: "space-b" }),
      makeSuggestion({ nodeId: "node-3", targetSpaceId: "space-a" }),
    ]);

    expect(maxConcurrentTransfers).toBe(1);
    expect(calls).toEqual([
      { ids: ["struct-1", "struct-3"], targetSpaceId: "space-a" },
      { ids: ["struct-2"], targetSpaceId: "space-b" },
    ]);
    expect(outcome.filedNodeIds).toEqual(["node-1", "node-3", "node-2"]);
    expect(outcome.failedCount).toBe(0);
    expect(mocks.createRelation).toHaveBeenCalledOnce();
    expect(mocks.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({
        spaceId: "space-a",
        sourceId: "node-1",
        targetId: "claim-1",
        kind: "supports",
      }),
    );
  });

  it("reports missing structure nodes and skips relation creation when move does not commit", async () => {
    const store = makeStore({
      structure: [
        { id: "struct-1", kind: "content", nodeId: "node-1", parentId: null, order: 0, locked: false },
      ],
      moveStructureNodes: vi.fn<SpaceStore["moveStructureNodes"]>().mockResolvedValue([]),
    });

    const outcome = await applyInboxTriageBatch(store, [
      makeSuggestion({
        nodeId: "node-1",
        targetSpaceId: "space-a",
        attachRelation: true,
        candidateRelation: {
          targetNodeId: "claim-1",
          targetTitle: "Claim",
          objectTypeId: "sys:claim",
          relationKind: "supports",
        },
      }),
      makeSuggestion({ nodeId: "node-missing", targetSpaceId: "space-a" }),
    ]);

    expect(outcome.filedNodeIds).toEqual([]);
    expect(outcome.failedCount).toBe(2);
    expect(outcome.firstError).toBeInstanceOf(Error);
    expect(mocks.createRelation).not.toHaveBeenCalled();
  });

  it("loads suggestions sorted by confidence and skips inbox as destination", async () => {
    mocks.loadDestinations.mockResolvedValue([
      { spaceId: "inbox", kind: "inbox", title: "Inbox", lastOpenedAt: 300, sections: [] },
      { spaceId: "space-a", kind: "space", title: "Alpha", lastOpenedAt: 200, sections: [] },
    ]);
    mocks.matchKnowledge
      .mockResolvedValueOnce({ duplicates: [], related: [], objects: [] })
      .mockResolvedValueOnce({
        duplicates: [],
        related: [
          {
            nodeId: "rel-1",
            spaceId: "space-a",
            spaceTitle: "Alpha",
            kind: "markdown",
            title: "Alpha notes",
            excerpt: "match",
            score: 0.92,
          },
        ],
        objects: [],
      });

    const store = makeStore({
      nodes: [
        {
          id: "node-low",
          type: "markdown",
          data: { kind: "markdown", title: "Unmatched", text: "misc" },
          initialPosition: { x: 0, y: 0 },
        },
        {
          id: "node-high",
          type: "markdown",
          data: { kind: "markdown", title: "Alpha note", text: "match" },
          initialPosition: { x: 0, y: 0 },
        },
      ],
    });

    const plan = await loadInboxTriageSuggestions(store);
    expect(plan.destinations.map((item) => item.spaceId)).toEqual(["space-a"]);
    expect(plan.suggestions.map((item) => item.nodeId)).toEqual(["node-high", "node-low"]);
    expect(plan.suggestions[0]?.selected).toBe(true);
    expect(plan.suggestions[1]?.selected).toBe(false);
  });
});
