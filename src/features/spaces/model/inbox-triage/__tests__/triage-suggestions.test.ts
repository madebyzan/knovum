import { describe, expect, it } from "vitest";

import type { KnowledgeMatchResponse } from "../../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import { SYSTEM_OBJECT_TYPE_IDS } from "../../knowledge/object-types";
import type { SpaceCanvasNode } from "../../nodes/canvas-node";
import {
  buildInboxTriageSuggestion,
  extractInboxNodeQueryText,
  retargetInboxTriageSuggestion,
  sortInboxTriageSuggestions,
  suggestedRelationKindForObject,
} from "../triage-suggestions";

const DESTINATIONS: QuickCaptureDestination[] = [
  { spaceId: "inbox", kind: "inbox", title: "Inbox", lastOpenedAt: 300, sections: [] },
  {
    spaceId: "space-ai",
    kind: "space",
    title: "AI Research",
    lastOpenedAt: 200,
    sections: [{ sectionId: "sec-1", title: "Benchmarks" }],
  },
  { spaceId: "space-product", kind: "space", title: "Product Roadmap", lastOpenedAt: 100, sections: [] },
];

const INBOX_NODE: SpaceCanvasNode = {
  id: "node-1",
  type: "markdown",
  data: {
    kind: "markdown",
    title: "Whisper latency benchmark",
    text: "Local Whisper transcription completes in under 600ms on Apple Silicon.",
  },
  initialPosition: { x: 0, y: 0 },
};

describe("inbox-triage suggestions", () => {
  it("extracts title and body query text cleanly", () => {
    expect(extractInboxNodeQueryText(INBOX_NODE)).toEqual({
      title: "Whisper latency benchmark",
      text: "Local Whisper transcription completes in under 600ms on Apple Silicon.",
    });
  });

  it("maps target knowledge object types to semantic relation kinds", () => {
    expect(suggestedRelationKindForObject(SYSTEM_OBJECT_TYPE_IDS.question)).toBe("answers");
    expect(suggestedRelationKindForObject(SYSTEM_OBJECT_TYPE_IDS.claim)).toBe("supports");
    expect(suggestedRelationKindForObject(SYSTEM_OBJECT_TYPE_IDS.concept)).toBe("related");
  });

  it("ranks target Spaces from hybrid + object matches and attaches candidate relation", () => {
    const matchResponse: KnowledgeMatchResponse = {
      duplicates: [],
      related: [
        {
          nodeId: "n-rel-1",
          spaceId: "space-ai",
          spaceTitle: "AI Research",
          kind: "markdown",
          title: "Local ASR notes",
          excerpt: "Whisper benchmarks",
          score: 0.85,
        },
        {
          nodeId: "n-rel-inbox",
          spaceId: "inbox",
          spaceTitle: "Inbox",
          kind: "markdown",
          title: "Self in inbox",
          excerpt: "Ignored because inbox",
          score: 1.0,
        },
      ],
      objects: [
        {
          nodeId: "obj-claim-1",
          spaceId: "space-ai",
          spaceTitle: "AI Research",
          objectTypeId: SYSTEM_OBJECT_TYPE_IDS.claim,
          title: "Local ASR is fast enough for live dictation",
          status: "draft",
          summary: null,
        },
      ],
    };

    const suggestion = buildInboxTriageSuggestion({
      node: INBOX_NODE,
      matchResponse,
      destinations: DESTINATIONS,
      inboxSpaceId: "inbox",
    })!;

    expect(suggestion.targetSpaceId).toBe("space-ai");
    expect(suggestion.selected).toBe(true);
    expect(suggestion.confidenceScore).toBeGreaterThan(1);
    expect(suggestion.candidateRelation).toEqual({
      targetNodeId: "obj-claim-1",
      targetTitle: "Local ASR is fast enough for live dictation",
      objectTypeId: SYSTEM_OBJECT_TYPE_IDS.claim,
      relationKind: "supports",
    });

    const retargeted = retargetInboxTriageSuggestion(
      suggestion,
      "space-product",
      DESTINATIONS,
      matchResponse,
    );
    expect(retargeted.targetSpaceId).toBe("space-product");
    expect(retargeted.candidateRelation).toBeUndefined();
    expect(retargeted.attachRelation).toBe(false);
  });

  it("falls back to most recent Space unchecked when there are zero local matches", () => {
    const suggestion = buildInboxTriageSuggestion({
      node: INBOX_NODE,
      matchResponse: { duplicates: [], related: [], objects: [] },
      destinations: DESTINATIONS,
      inboxSpaceId: "inbox",
    })!;
    expect(suggestion.targetSpaceId).toBe("space-ai");
    expect(suggestion.confidenceScore).toBe(0);
    expect(suggestion.selected).toBe(false);
  });

  it("sorts selected and higher-confidence suggestions ahead of unmatched items", () => {
    const unmatched = buildInboxTriageSuggestion({
      node: INBOX_NODE,
      matchResponse: { duplicates: [], related: [], objects: [] },
      destinations: DESTINATIONS,
      inboxSpaceId: "inbox",
    })!;
    const matched = { ...unmatched, nodeId: "node-2", confidenceScore: 0.9, selected: true };
    const stronger = { ...unmatched, nodeId: "node-3", confidenceScore: 1.4, selected: true };

    expect(sortInboxTriageSuggestions([unmatched, matched, stronger]).map((item) => item.nodeId)).toEqual([
      "node-3",
      "node-2",
      "node-1",
    ]);
  });
});
