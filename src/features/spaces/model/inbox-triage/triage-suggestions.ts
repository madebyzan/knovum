import { maxBy, round } from "es-toolkit";

import type { KnowledgeMatchResponse } from "../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { KnowledgeObjectMatch } from "../../../../shared/contracts/generated/spaces/KnowledgeObjectMatch";
import type { QuickCaptureDestination } from "../../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import type { RelationKind } from "../../../../shared/contracts/generated/spaces/RelationKind";
import { SYSTEM_OBJECT_TYPE_IDS } from "../knowledge/object-types";
import { isSpaceSemanticNode } from "../knowledge/semantic-node";
import type { SpaceCanvasNode } from "../nodes/canvas-node";

type InboxTriageMatchState = "pending" | "ready" | "failed";

interface InboxTriageCandidateRelation {
  readonly targetNodeId: string;
  readonly targetTitle: string;
  readonly objectTypeId: string;
  readonly relationKind: RelationKind;
}

export interface InboxTriageSuggestion {
  readonly nodeId: string;
  readonly nodeTitle: string;
  readonly nodeKind: SpaceCanvasNode["data"]["kind"];
  readonly targetSpaceId: string;
  readonly targetSpaceTitle: string;
  readonly confidenceScore: number;
  readonly matchedEvidenceTitle?: string | undefined;
  readonly candidateRelation?: InboxTriageCandidateRelation | undefined;
  readonly shouldAttachRelation: boolean;
  readonly selected: boolean;
  readonly matchState: InboxTriageMatchState;
  readonly manuallyOverridden: boolean;
}

const OBJECT_MATCH_SPACE_BOOST = 0.65;

export function selectInboxTriageCandidates(nodes: readonly SpaceCanvasNode[]): readonly SpaceCanvasNode[] {
  return nodes.filter(isSpaceSemanticNode);
}

export function filterTargetTriageDestinations(
  destinations: readonly QuickCaptureDestination[],
  inboxSpaceId: string,
): readonly QuickCaptureDestination[] {
  return destinations.filter(
    (destination) => destination.kind !== "inbox" && destination.spaceId !== inboxSpaceId,
  );
}

export function createPendingInboxTriageSuggestion(node: SpaceCanvasNode): InboxTriageSuggestion {
  return {
    nodeId: node.id,
    nodeTitle: node.data.title.trim() || node.id,
    nodeKind: node.data.kind,
    targetSpaceId: "",
    targetSpaceTitle: "",
    confidenceScore: 0,
    shouldAttachRelation: false,
    selected: false,
    matchState: "pending",
    manuallyOverridden: false,
  };
}

export function extractInboxNodeQueryText(node: SpaceCanvasNode): {
  readonly title: string;
  readonly text: string;
  readonly url?: string | undefined;
} {
  const data = node.data;
  const title = data.title.trim();
  if (data.kind === "markdown") return { title, text: data.text.trim().slice(0, 600) };
  if (data.kind === "note") return { title, text: data.plainText.trim().slice(0, 600) };
  if (data.kind === "website") {
    return {
      title,
      text: (data.description ?? data.contentPreview ?? "").trim().slice(0, 600),
      url: data.url,
    };
  }
  if (data.kind === "object") {
    const values = Object.values(data.properties)
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
      .join(" ");
    return { title, text: values.slice(0, 600) };
  }
  return { title, text: title };
}

export function resolveSuggestedRelationKind(objectTypeId: string): RelationKind {
  if (objectTypeId === SYSTEM_OBJECT_TYPE_IDS.question) return "answers";
  if (objectTypeId === SYSTEM_OBJECT_TYPE_IDS.claim || objectTypeId === SYSTEM_OBJECT_TYPE_IDS.decision) {
    return "supports";
  }
  return "related";
}

function pickCandidateRelationForSpace(
  spaceId: string,
  objects: readonly KnowledgeObjectMatch[],
): InboxTriageCandidateRelation | undefined {
  const match = objects.find((item) => item.spaceId === spaceId);
  if (!match) return undefined;
  return {
    targetNodeId: match.nodeId,
    targetTitle: match.title,
    objectTypeId: match.objectTypeId,
    relationKind: resolveSuggestedRelationKind(match.objectTypeId),
  };
}

function scoreDestinationSpaces(
  matchResponse: KnowledgeMatchResponse,
  candidateSpaceIds: ReadonlySet<string>,
): { readonly scores: Map<string, number>; readonly topMatchTitleBySpace: Map<string, string> } {
  const scores = new Map<string, number>();
  const topMatchTitleBySpace = new Map<string, string>();
  const record = (spaceId: string, title: string, weight: number) => {
    if (!candidateSpaceIds.has(spaceId)) return;
    scores.set(spaceId, (scores.get(spaceId) ?? 0) + weight);
    if (!topMatchTitleBySpace.has(spaceId)) topMatchTitleBySpace.set(spaceId, title);
  };
  for (const related of matchResponse.related) {
    record(
      related.spaceId,
      related.title,
      Number.isFinite(related.score) && related.score > 0 ? related.score : 0.35,
    );
  }
  for (const obj of matchResponse.objects) {
    record(obj.spaceId, obj.title, OBJECT_MATCH_SPACE_BOOST);
  }
  return { scores, topMatchTitleBySpace };
}

interface BuildInboxTriageSuggestionInput {
  readonly node: SpaceCanvasNode;
  readonly matchResponse: KnowledgeMatchResponse;
  readonly destinations: readonly QuickCaptureDestination[];
  readonly inboxSpaceId: string;
}

export function buildInboxTriageSuggestion(
  input: BuildInboxTriageSuggestionInput,
): InboxTriageSuggestion | undefined {
  const targetDestinations = filterTargetTriageDestinations(input.destinations, input.inboxSpaceId);
  if (!targetDestinations.length) return undefined;

  const destinationIds = new Set(targetDestinations.map((item) => item.spaceId));
  const { scores, topMatchTitleBySpace } = scoreDestinationSpaces(input.matchResponse, destinationIds);
  const best = maxBy(targetDestinations, (candidate) => scores.get(candidate.spaceId) ?? 0);
  const bestScore = best ? (scores.get(best.spaceId) ?? 0) : 0;
  if (!best || bestScore <= 0) {
    return { ...createPendingInboxTriageSuggestion(input.node), matchState: "ready" };
  }

  const candidateRelation = pickCandidateRelationForSpace(best.spaceId, input.matchResponse.objects);
  return {
    nodeId: input.node.id,
    nodeTitle: input.node.data.title.trim() || input.node.id,
    nodeKind: input.node.data.kind,
    targetSpaceId: best.spaceId,
    targetSpaceTitle: best.title,
    confidenceScore: round(bestScore, 2),
    matchedEvidenceTitle: topMatchTitleBySpace.get(best.spaceId),
    candidateRelation,
    shouldAttachRelation: Boolean(candidateRelation),
    selected: true,
    matchState: "ready",
    manuallyOverridden: false,
  };
}

export function applyInboxTriageMatch(
  current: InboxTriageSuggestion,
  input: BuildInboxTriageSuggestionInput,
): InboxTriageSuggestion {
  if (current.manuallyOverridden) {
    const candidateRelation = pickCandidateRelationForSpace(
      current.targetSpaceId,
      input.matchResponse.objects,
    );
    return {
      ...current,
      candidateRelation,
      shouldAttachRelation: current.shouldAttachRelation && Boolean(candidateRelation),
      matchState: "ready",
    };
  }
  return buildInboxTriageSuggestion(input) ?? { ...current, matchState: "ready" };
}

export function retargetInboxTriageSuggestion(
  suggestion: InboxTriageSuggestion,
  nextSpaceId: string,
  destinations: readonly QuickCaptureDestination[],
  matchResponse?: KnowledgeMatchResponse,
): InboxTriageSuggestion {
  const destination = destinations.find((item) => item.spaceId === nextSpaceId);
  if (!destination) return suggestion;
  const candidateRelation = matchResponse
    ? pickCandidateRelationForSpace(destination.spaceId, matchResponse.objects)
    : undefined;
  return {
    ...suggestion,
    targetSpaceId: destination.spaceId,
    targetSpaceTitle: destination.title,
    candidateRelation,
    shouldAttachRelation: Boolean(candidateRelation),
    selected: true,
    manuallyOverridden: true,
  };
}
