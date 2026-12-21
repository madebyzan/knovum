import type { KnowledgeMatchResponse } from "../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import {
  buildInboxTriageSuggestion,
  extractInboxNodeQueryText,
  type InboxTriageSuggestion,
} from "../../model/inbox-triage/triage-suggestions";
import { isSpaceSemanticNode } from "../../model/knowledge/semantic-node";
import { canonicalRelationEndpoints } from "../../model/relations/relation";
import {
  loadInboxTriageDestinations,
  matchInboxTriageKnowledge,
} from "../../structure/inbox-triage-operations";
import { createRelation } from "../../structure/relations/relation-operations";
import type { useSpaceStore } from "../space-store";

type SpaceStore = ReturnType<typeof useSpaceStore>;

export interface InboxTriagePlan {
  readonly destinations: readonly QuickCaptureDestination[];
  readonly suggestions: readonly InboxTriageSuggestion[];
  readonly matchesByNodeId: ReadonlyMap<string, KnowledgeMatchResponse>;
}

export interface InboxTriageBatchOutcome {
  readonly filedNodeIds: readonly string[];
  readonly failedCount: number;
  readonly firstError?: unknown;
}

const MAX_TRIAGE_ITEMS = 25;

export async function loadInboxTriageSuggestions(store: SpaceStore): Promise<InboxTriagePlan> {
  const inboxSpaceId = store.activeSpaceId;
  if (!inboxSpaceId) {
    return { destinations: [], suggestions: [], matchesByNodeId: new Map() };
  }
  const destinations = await loadInboxTriageDestinations();
  const targetSpaces = destinations.filter(
    (destination) => destination.kind !== "inbox" && destination.spaceId !== inboxSpaceId,
  );
  if (!targetSpaces.length) {
    return { destinations: [], suggestions: [], matchesByNodeId: new Map() };
  }

  const targetSpaceIds = targetSpaces.map((destination) => destination.spaceId);
  const candidates = store.nodes.filter(isSpaceSemanticNode).slice(0, MAX_TRIAGE_ITEMS);
  const matchEntries = await Promise.all(
    candidates.map(async (node) => {
      const query = extractInboxNodeQueryText(node);
      const response = await matchInboxTriageKnowledge({
        query: query.title || null,
        title: query.title || null,
        text: query.text || null,
        url: query.url ?? null,
        spaceIds: targetSpaceIds,
        limit: 6,
      });
      return [node, response] as const;
    }),
  );

  const matchesByNodeId = new Map<string, KnowledgeMatchResponse>();
  const suggestions: InboxTriageSuggestion[] = [];
  for (const [node, matchResponse] of matchEntries) {
    matchesByNodeId.set(node.id, matchResponse);
    const suggestion = buildInboxTriageSuggestion({
      node,
      matchResponse,
      destinations: targetSpaces,
      inboxSpaceId,
    });
    if (suggestion) suggestions.push(suggestion);
  }
  return { destinations: targetSpaces, suggestions, matchesByNodeId };
}

export async function applyInboxTriageSuggestion(
  store: SpaceStore,
  suggestion: InboxTriageSuggestion,
): Promise<void> {
  await store.moveStructureNodes([suggestion.nodeId], suggestion.targetSpaceId);
  if (suggestion.attachRelation && suggestion.candidateRelation) {
    const relation = suggestion.candidateRelation;
    const [sourceId, targetId] = canonicalRelationEndpoints(
      suggestion.nodeId,
      relation.targetNodeId,
      relation.relationKind,
    );
    const now = Date.now();
    await createRelation({
      id: crypto.randomUUID(),
      spaceId: suggestion.targetSpaceId,
      sourceId,
      targetId,
      kind: relation.relationKind,
      origin: "asserted",
      rationale: "",
      status: "active",
      actorKind: "human",
      createdAt: now,
      updatedAt: now,
    });
  }
}

export async function applyInboxTriageBatch(
  store: SpaceStore,
  items: readonly InboxTriageSuggestion[],
): Promise<InboxTriageBatchOutcome> {
  const results = await Promise.allSettled(
    items.map(async (item) => {
      await applyInboxTriageSuggestion(store, item);
      return item.nodeId;
    }),
  );
  const filedNodeIds: string[] = [];
  let failedCount = 0;
  let firstError: unknown;
  for (const result of results) {
    if (result.status === "fulfilled") {
      filedNodeIds.push(result.value);
    } else {
      failedCount += 1;
      firstError ??= result.reason;
    }
  }
  return { filedNodeIds, failedCount, firstError };
}
