import type { Ref } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { RelationKind } from "../../../../shared/contracts/generated/spaces/RelationKind";
import type { StrictOmit } from "../../../../shared/contracts/strict-omit";
import { toast } from "../../../../shared/ui/toast";
import type { SpaceRelation } from "../../model/relations/relation";
import { beginSpaceMutation } from "../../structure/history/mutation-barrier";
import { recordSpaceHistory, type SpaceHistoryState } from "../../structure/history/stack";
import {
  createRelation as persistRelation,
  revokeRelation,
  revokeRelations,
  restoreRelation,
  restoreRelations,
  updateRelation,
} from "../../structure/relations/relation-operations";
import {
  createRelation,
  reviseRelation,
  selectRelationsForSpace,
  type CreateRelationInput as OwnedCreateRelationInput,
  type RelationPatch,
} from "../../structure/relations/relation-policy";
import { loadSpaceSessionProjection } from "../space-projection";

export interface RelationContext {
  activeSpaceId: Ref<string | undefined>;
  relations: Ref<SpaceRelation[]>;
  history: SpaceHistoryState;
}

interface CreateRelationInput extends StrictOmit<OwnedCreateRelationInput, "spaceId"> {
  spaceId?: string;
}

export async function createSpaceRelation(context: RelationContext, input: CreateRelationInput) {
  const spaceId = input.spaceId ?? context.activeSpaceId.value;
  if (!spaceId) return;
  const decision = createRelation(
    {
      spaceId,
      sourceId: input.sourceId,
      targetId: input.targetId,
      kind: input.kind,
      ...(input.rationale === undefined ? {} : { rationale: input.rationale }),
    },
    context.activeSpaceId.value === spaceId ? context.relations.value : [],
  );
  if (!decision || decision.kind === "duplicate") return decision?.relation;
  const relation = decision.relation;
  const release = beginSpaceMutation(context.history);
  try {
    await persistRelation(relation);
    if (context.activeSpaceId.value === spaceId) {
      addRelation(context, relation);
      recordSpaceHistory(context.history, historyForInsert(context, relation));
    }
  } finally {
    release();
  }
  return relation;
}

export async function changeSpaceRelationKind(
  context: RelationContext,
  relationId: string,
  kind: RelationKind,
) {
  const current = context.relations.value.find((relation) => relation.id === relationId);
  if (!current || current.kind === kind) return;
  return updateSpaceRelation(context, relationId, { kind });
}

export async function updateSpaceRelation(
  context: RelationContext,
  relationId: string,
  patch: RelationPatch,
) {
  const current = context.relations.value.find((relation) => relation.id === relationId);
  if (!current) return;
  const decision = reviseRelation(current, patch, context.relations.value);
  if (decision.kind === "duplicate") {
    await removeSpaceRelation(context, relationId);
    return decision.relation;
  }
  const next = decision.relation;
  const release = beginSpaceMutation(context.history);
  try {
    await updateRelation(next);
    if (context.activeSpaceId.value === current.spaceId) {
      replaceRelation(context, next);
      if (current.kind === "reference" && next.kind !== "reference") {
        await refreshRelationsFromServer(context, current.spaceId);
      }
      recordSpaceHistory(context.history, {
        undo: () => persistState(context, current, next.kind),
        redo: () => persistState(context, next, current.kind),
      });
    }
  } finally {
    release();
  }
  return next;
}

export async function removeSpaceRelation(context: RelationContext, relationId: string) {
  await removeSpaceRelations(context, [relationId]);
}

export async function removeSpaceRelations(context: RelationContext, relationIds: readonly string[]) {
  const spaceId = context.activeSpaceId.value;
  const selection = selectRelationsForSpace(context.relations.value, relationIds, spaceId);
  if (!selection || !spaceId) return;
  const release = beginSpaceMutation(context.history);
  try {
    await revokeRelations(selection.ids);
    removeRelationsFromState(context, spaceId, selection.ids);
    const touchedReference = selection.relations.some((item) => item.kind === "reference");
    if (touchedReference) await refreshRelationsFromServer(context, spaceId);
    if (context.activeSpaceId.value === spaceId) {
      recordSpaceHistory(context.history, {
        undo: async () => {
          await restoreRelations(selection.ids);
          for (const relation of selection.relations) addRelation(context, relation);
        },
        redo: async () => {
          await revokeRelations(selection.ids);
          removeRelationsFromState(context, spaceId, selection.ids);
          if (touchedReference) await refreshRelationsFromServer(context, spaceId);
        },
      });
    }
  } finally {
    release();
  }
}

function historyForInsert(context: RelationContext, relation: SpaceRelation) {
  return {
    undo: async () => {
      await revokeRelation(relation.id);
      removeRelationFromState(context, relation);
      if (relation.kind === "reference") await refreshRelationsFromServer(context, relation.spaceId);
    },
    redo: async () => {
      await restoreRelation(relation.id);
      addRelation(context, relation);
    },
  };
}

async function persistState(context: RelationContext, relation: SpaceRelation, previousKind: RelationKind) {
  await updateRelation(relation);
  if (context.activeSpaceId.value !== relation.spaceId) return;
  replaceRelation(context, relation);
  if (previousKind === "reference" && relation.kind !== "reference") {
    await refreshRelationsFromServer(context, relation.spaceId);
  }
}

async function refreshRelationsFromServer(context: RelationContext, spaceId: string) {
  if (context.activeSpaceId.value !== spaceId) return;
  try {
    const projection = await loadSpaceSessionProjection(spaceId);
    if (context.activeSpaceId.value === spaceId) context.relations.value = projection.relations;
  } catch (error) {
    if (context.activeSpaceId.value === spaceId) toast.error(getErrorMessage(error));
  }
}

function isShadowedWikiLink(candidate: SpaceRelation, promoted: SpaceRelation) {
  return (
    promoted.origin === "asserted" &&
    promoted.kind === "reference" &&
    candidate.origin === "wikilink" &&
    candidate.kind === "reference" &&
    candidate.sourceId === promoted.sourceId &&
    candidate.targetId === promoted.targetId
  );
}

function addRelation(context: RelationContext, relation: SpaceRelation) {
  if (
    context.activeSpaceId.value === relation.spaceId &&
    !context.relations.value.some((candidate) => candidate.id === relation.id)
  ) {
    const filtered = context.relations.value.filter((candidate) => !isShadowedWikiLink(candidate, relation));
    context.relations.value = [...filtered, relation];
  }
}

function removeRelationFromState(context: RelationContext, relation: SpaceRelation) {
  if (context.activeSpaceId.value !== relation.spaceId) return;
  context.relations.value = context.relations.value.filter((candidate) => candidate.id !== relation.id);
}

function removeRelationsFromState(context: RelationContext, spaceId: string, relationIds: readonly string[]) {
  if (context.activeSpaceId.value !== spaceId) return;
  const removed = new Set(relationIds);
  context.relations.value = context.relations.value.filter(({ id }) => !removed.has(id));
}

function replaceRelation(context: RelationContext, next: SpaceRelation) {
  if (context.activeSpaceId.value !== next.spaceId) return;
  context.relations.value = context.relations.value
    .filter((candidate) => candidate.id === next.id || !isShadowedWikiLink(candidate, next))
    .map((relation) => (relation.id === next.id ? next : relation));
}
