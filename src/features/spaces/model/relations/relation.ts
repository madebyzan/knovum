import type { KnowledgeActorKind } from "../../../../shared/contracts/generated/spaces/KnowledgeActorKind";
import type { RelationKind } from "../../../../shared/contracts/generated/spaces/RelationKind";
import type { RelationOrigin } from "../../../../shared/contracts/generated/spaces/RelationOrigin";
import type { RelationStatus } from "../../../../shared/contracts/generated/spaces/RelationStatus";
import { compareUtf8Binary } from "../text";

export function isSymmetricRelationKind(kind: unknown): kind is "related" | "contradicts" {
  return kind === "related" || kind === "contradicts";
}

export function canonicalRelationEndpoints(
  sourceId: string,
  targetId: string,
  kind: RelationKind,
): [string, string] {
  return isSymmetricRelationKind(kind) && compareUtf8Binary(sourceId, targetId) > 0
    ? [targetId, sourceId]
    : [sourceId, targetId];
}

export interface SpaceRelation {
  id: string;
  spaceId: string;
  sourceId: string;
  targetId: string;
  kind: RelationKind;
  origin: RelationOrigin;
  rationale: string;
  status: RelationStatus;
  statusBeforeInvalidation?: "active" | "contested" | null;
  confidence?: number;
  actorKind: KnowledgeActorKind;
  actorId?: string;
  createdAt: number;
  updatedAt: number;
}

export function areSpaceRelationsEqual(
  current: readonly SpaceRelation[],
  next: readonly SpaceRelation[],
): boolean {
  if (current.length !== next.length) return false;
  return next.every((rel, idx) => {
    const prev = current[idx];
    return (
      prev !== undefined &&
      prev.id === rel.id &&
      prev.sourceId === rel.sourceId &&
      prev.targetId === rel.targetId &&
      prev.kind === rel.kind &&
      prev.origin === rel.origin &&
      prev.status === rel.status &&
      prev.rationale === rel.rationale
    );
  });
}
