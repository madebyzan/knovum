import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KnowledgeMatchRequest } from "../../../../../shared/contracts/generated/spaces/KnowledgeMatchRequest";
import type { KnowledgeMatchResponse } from "../../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import type { InboxTriageSuggestion } from "../../../model/inbox-triage/triage-suggestions";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import type { useSpaceStore } from "../../space-store";
import { applyInboxTriageBatch, loadInboxTriageTargets } from "../inbox-triage-actions";
import { createInboxTriageMatcher } from "../inbox-triage-matcher";

const mocks = vi.hoisted(() => ({
  loadDestinations: vi.fn<() => Promise<QuickCaptureDestination[]>>(),
  matchKnowledge: vi.fn<(request: KnowledgeMatchRequest) => Promise<KnowledgeMatchResponse>>(),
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
    shouldAttachRelation: false,
    selected: true,
    matchState: "ready",
    manuallyOverridden: false,
    ...overrides,
  };
}

function makeMarkdownNodes(count: number): SpaceCanvasNode[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `node-${index}`,
    type: "markdown" as const,
    data: { kind: "markdown" as const, title: `Note ${index}`, text: `Body ${index}` },
    initialPosition: { x: 0, y: 0 },
  }));
}

describe("inbox-triage actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createRelation.mockResolvedValue(undefined);
  });

  it("maps content nodeId to structureNodeId and serializes grouped transfers per target Space", async () => {
    let activeTransfers = 0;
    let maxConcurrentTransfers = 0;
    const calls: Array<{
      ids: readonly string[];
      targetSpaceId: string;
      dependencyPolicy?: string | undefined;
    }> = [];

    const moveStructureNodes = vi.fn<SpaceStore["moveStructureNodes"]>(
      async (ids: readonly string[], targetSpaceId: string, options) => {
        activeTransfers += 1;
        maxConcurrentTransfers = Math.max(maxConcurrentTransfers, activeTransfers);
        calls.push({ ids: [...ids], targetSpaceId, dependencyPolicy: options?.dependencyPolicy });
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
        shouldAttachRelation: true,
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
      { ids: ["struct-1", "struct-3"], targetSpaceId: "space-a", dependencyPolicy: "sever-crossing" },
      { ids: ["struct-2"], targetSpaceId: "space-b", dependencyPolicy: "sever-crossing" },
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
        shouldAttachRelation: true,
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

  it("loads target destinations excluding inbox", async () => {
    mocks.loadDestinations.mockResolvedValue([
      { spaceId: "inbox", kind: "inbox", title: "Inbox", lastOpenedAt: 300, sections: [] },
      { spaceId: "space-a", kind: "space", title: "Alpha", lastOpenedAt: 200, sections: [] },
    ]);
    const targets = await loadInboxTriageTargets(makeStore({}));
    expect(targets.map((item) => item.spaceId)).toEqual(["space-a"]);
  });

  it("prioritizes scrolled viewport items first and stops immediately when cancelled or skipped", async () => {
    const resolvers: Array<() => void> = [];
    const requestedTitles: string[] = [];
    mocks.matchKnowledge.mockImplementation(
      (request) =>
        new Promise<KnowledgeMatchResponse>((resolve) => {
          requestedTitles.push(request.title ?? "");
          resolvers.push(() => resolve({ duplicates: [], related: [], objects: [] }));
        }),
    );

    const matched: string[] = [];
    const matcher = createInboxTriageMatcher({
      nodes: makeMarkdownNodes(20),
      targetSpaceIds: ["space-a"],
      onMatch: (nodeId) => matched.push(nodeId),
      onError: () => undefined,
      onProgress: () => undefined,
      onComplete: () => undefined,
    });

    // Initial 3 workers start on items 0, 1, 2
    expect(requestedTitles).toEqual(["Note 0", "Note 1", "Note 2"]);

    // User scrolls down to items 15..19 and files item 16 before it runs
    matcher.setVisibleRange(15, 19);
    matcher.skip(new Set(["node-16"]));

    // Finish first worker -> next picked item should be inside viewport (15 - buffer 4 = 11)
    resolvers.shift()?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(requestedTitles[3]).toBe("Note 11");

    // Cancel stops scheduling any further requests
    matcher.cancel();
    while (resolvers.length) resolvers.shift()?.();
    await Promise.resolve();
    expect(requestedTitles.length).toBe(4);
    expect(matched).toEqual(["node-0"]);
  });
});
