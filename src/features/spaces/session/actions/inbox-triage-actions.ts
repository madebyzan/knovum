import { compact, groupBy, partition } from "es-toolkit";
import pLimit from "p-limit";

import type { KnowledgeMatchResponse } from "../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import {
  buildInboxTriageSuggestion,
  extractInboxNodeQueryText,
  filterTargetTriageDestinations,
  selectInboxTriageCandidates,
  sortInboxTriageSuggestions,
  type InboxTriageSuggestion,
} from "../../model/inbox-triage/triage-suggestions";
import { canonicalRelationEndpoints } from "../../model/relations/relation";
import { createStructureIndex } from "../../model/structure/structure-index";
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

const MATCH_CONCURRENCY = 4;

export async function loadInboxTriageSuggestions(store: SpaceStore): Promise<InboxTriagePlan> {
  const inboxSpaceId = store.activeSpaceId;
  if (!inboxSpaceId) {
    return { destinations: [], suggestions: [], matchesByNodeId: new Map() };
  }
  const targetSpaces = filterTargetTriageDestinations(await loadInboxTriageDestinations(), inboxSpaceId);
  if (!targetSpaces.length) {
    return { destinations: [], suggestions: [], matchesByNodeId: new Map() };
  }

  const targetSpaceIds = targetSpaces.map((destination) => destination.spaceId);
  const limit = pLimit(MATCH_CONCURRENCY);
  const matchEntries = await Promise.all(
    selectInboxTriageCandidates(store.nodes).map((node) =>
      limit(async () => {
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
    ),
  );

  const matchesByNodeId = new Map(matchEntries.map(([node, response]) => [node.id, response]));
  const suggestions = compact(
    matchEntries.map(([node, matchResponse]) =>
      buildInboxTriageSuggestion({ node, matchResponse, destinations: targetSpaces, inboxSpaceId }),
    ),
  );
  return {
    destinations: targetSpaces,
    suggestions: sortInboxTriageSuggestions(suggestions),
    matchesByNodeId,
  };
}

async function attachSuggestedRelations(
  movedItems: readonly InboxTriageSuggestion[],
): Promise<{ readonly failedCount: number; readonly firstError?: unknown }> {
  const toAttach = movedItems.filter((item) => item.attachRelation && item.candidateRelation);
  if (!toAttach.length) return { failedCount: 0 };

  const results = await Promise.allSettled(
    toAttach.map((item) => {
      const relation = item.candidateRelation!;
      const [sourceId, targetId] = canonicalRelationEndpoints(
        item.nodeId,
        relation.targetNodeId,
        relation.relationKind,
      );
      const now = Date.now();
      return createRelation({
        id: crypto.randomUUID(),
        spaceId: item.targetSpaceId,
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
    }),
  );

  const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  return { failedCount: rejected.length, firstError: rejected[0]?.reason };
}

async function applyTargetSpaceTransfer(
  store: SpaceStore,
  targetSpaceId: string,
  groupItems: readonly InboxTriageSuggestion[],
): Promise<InboxTriageBatchOutcome> {
  const structureByNode = createStructureIndex(store.editSnapshot.structure).structureNodeIdByNodeId;
  const [resolved, missing] = partition(groupItems, (item) => structureByNode.has(item.nodeId));
  const missingError = missing[0]
    ? new Error(`Structure node not found for Inbox item: ${missing[0].nodeId}`)
    : undefined;
  if (!resolved.length) {
    return { filedNodeIds: [], failedCount: missing.length, firstError: missingError };
  }

  let movedStructureIds: string[];
  try {
    movedStructureIds = await store.moveStructureNodes(
      resolved.map((item) => structureByNode.get(item.nodeId)!),
      targetSpaceId,
    );
  } catch (caught) {
    return {
      filedNodeIds: [],
      failedCount: missing.length + resolved.length,
      firstError: missingError ?? caught,
    };
  }

  const movedSet = new Set(movedStructureIds);
  const [moved, unmoved] = partition(resolved, (item) => movedSet.has(structureByNode.get(item.nodeId)!));
  const unmovedError = unmoved.length
    ? new Error("Some selected Inbox items could not be moved to the target Space")
    : undefined;
  const relationOutcome = await attachSuggestedRelations(moved);
  return {
    filedNodeIds: moved.map((item) => item.nodeId),
    failedCount: missing.length + unmoved.length + relationOutcome.failedCount,
    firstError: missingError ?? unmovedError ?? relationOutcome.firstError,
  };
}

export async function applyInboxTriageBatch(
  store: SpaceStore,
  items: readonly InboxTriageSuggestion[],
): Promise<InboxTriageBatchOutcome> {
  const filedNodeIds: string[] = [];
  let failedCount = 0;
  let firstError: unknown;

  for (const [targetSpaceId, groupItems] of Object.entries(groupBy(items, (item) => item.targetSpaceId))) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Space transfers serialize per destination Space to respect optimistic editRevision locks.
    const outcome = await applyTargetSpaceTransfer(store, targetSpaceId, groupItems);
    filedNodeIds.push(...outcome.filedNodeIds);
    failedCount += outcome.failedCount;
    firstError ??= outcome.firstError;
  }

  return { filedNodeIds, failedCount, firstError };
}
