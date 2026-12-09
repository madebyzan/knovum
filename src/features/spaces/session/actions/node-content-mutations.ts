import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { useTaskStore } from "../../../../foundation/tasks/task-store";
import { cleanupDeletedSpaceAssets } from "../../assets/asset-operations";
import { applySpaceNodeContent } from "../../canvas/core/node";
import { spaceNodeSizePolicy, spaceNodeSupportsContentSizing } from "../../canvas/core/node-size";
import { refreshEnrichmentJobs } from "../../enrichment/enrichment-jobs-query";
import { didNodeWikiLinksChange } from "../../model/knowledge/wikilink-target";
import type { SpaceNodePayload } from "../../model/nodes/node-payload";
import { validateSpaceNodePayload } from "../../model/nodes/node-validation";
import { areSpaceRelationsEqual } from "../../model/relations/relation";
import { beginSpaceMutation } from "../../structure/history/mutation-barrier";
import { requireActiveSpaceId, type SpaceMutationContext } from "../../structure/history/mutation-context";
import { scheduleKnowledgeIndex } from "../../structure/indexing/index-scheduler";
import {
  discardPendingContent as persistPendingContentDiscard,
  updateNodePayload,
  type NodePayloadChangeInput,
} from "../../structure/nodes/node-operations";
import { spaceEditOperations } from "../../structure/space-edit-operations";
import { invalidateSpaceWikiLinks } from "../../structure/wikilinks-query";
import { loadSpaceSessionProjection } from "../space-projection";

export function createNodeContentMutations(context: SpaceMutationContext) {
  async function refreshCommittedGeometry(spaceId: string) {
    const snapshot = await spaceEditOperations.load(spaceId);
    if (
      context.activeSpaceId.value === spaceId &&
      context.editSnapshot.value.editRevision < snapshot.editRevision
    )
      context.editSnapshot.value = snapshot;
  }

  async function saveNodeContent(change: NodePayloadChangeInput) {
    const releaseMutation = beginSpaceMutation(context.history);
    try {
      const spaceId = requireActiveSpaceId(context.activeSpaceId);
      const result = await persistNodeContent(spaceId, change);
      afterSaved(spaceId, change.id, result.affectsWikiLinks);
    } finally {
      releaseMutation();
    }
  }

  async function saveNodeContentForSpace(spaceId: string, change: NodePayloadChangeInput) {
    const releaseMutation = beginSpaceMutation(context.history);
    try {
      const result = await persistNodeContent(spaceId, change);
      afterSaved(spaceId, change.id, result.affectsWikiLinks);
      return result.data;
    } finally {
      releaseMutation();
    }
  }

  async function savePendingNodeContentForSpace(spaceId: string, change: NodePayloadChangeInput) {
    await persistNodeContent(spaceId, change);
  }

  async function persistNodeContent(spaceId: string, change: NodePayloadChangeInput) {
    const validated = validateSpaceNodePayload(change.data);
    const previous = context.nodes.value.find((node) => node.id === change.id)?.data;
    const committed = await updateNodePayload(spaceId, { ...change, data: validated });
    patchActiveNodeContent(spaceId, change.id, committed.data);
    const relationsChanged = applyCommittedRelations(
      spaceId,
      committed.relations,
      context.activeSpaceId.value,
      context.relations,
    );
    if (
      committed.editSnapshot &&
      context.activeSpaceId.value === spaceId &&
      committed.editSnapshot.editRevision > context.editSnapshot.value.editRevision
    )
      context.editSnapshot.value = committed.editSnapshot;
    const affectsWikiLinks = relationsChanged || didNodeWikiLinksChange(previous, committed.data);
    return { data: committed.data, affectsWikiLinks };
  }

  function applyNodeContentForSpace(spaceId: string, nodeId: string, payload: SpaceNodePayload) {
    const validated = validateSpaceNodePayload(payload);
    const previous = context.nodes.value.find((node) => node.id === nodeId)?.data;
    patchActiveNodeContent(spaceId, nodeId, validated);
    if (
      context.activeSpaceId.value === spaceId &&
      previous &&
      spaceNodeSupportsContentSizing(validated) &&
      spaceNodeSizePolicy(previous).contentAspect?.ratio !==
        spaceNodeSizePolicy(validated).contentAspect?.ratio
    )
      void refreshCommittedGeometry(spaceId).catch((error: unknown) => {
        const tasks = useTaskStore();
        tasks.fail(tasks.start(validated.title), getErrorMessage(error));
      });
    scheduleKnowledgeIndex(spaceId, [nodeId]);
  }

  async function discardPendingContent(spaceId: string, nodeId: string) {
    const discardReceipt = await persistPendingContentDiscard({
      spaceId,
      nodeId,
      mutationId: crypto.randomUUID(),
    });
    if (context.activeSpaceId.value === spaceId) {
      const projection = await loadSpaceSessionProjection(spaceId);
      if (
        context.activeSpaceId.value === spaceId &&
        projection.editSnapshot.editRevision >= context.editSnapshot.value.editRevision
      ) {
        context.nodes.value = projection.nodes;
        context.editSnapshot.value = projection.editSnapshot;
      }
    }
    if (discardReceipt.assetCleanupCandidates.length) {
      await cleanupDeletedSpaceAssets(discardReceipt.assetCleanupCandidates);
    }
  }

  function patchActiveNodeContent(spaceId: string, nodeId: string, payload: SpaceNodePayload) {
    if (context.activeSpaceId.value !== spaceId) return;
    context.nodes.value = context.nodes.value.map((node) =>
      node.id === nodeId ? applySpaceNodeContent(node, payload) : node,
    );
  }

  return {
    applyNodeContentForSpace,
    discardPendingContent,
    saveNodeContent,
    saveNodeContentForSpace,
    savePendingNodeContentForSpace,
  };
}

function applyCommittedRelations(
  spaceId: string,
  next: SpaceMutationContext["relations"]["value"] | null | undefined,
  activeSpaceId: string | undefined,
  target: SpaceMutationContext["relations"],
): boolean {
  if (!next || activeSpaceId !== spaceId) return false;
  if (areSpaceRelationsEqual(target.value, next)) return false;
  target.value = next;
  return true;
}

function afterSaved(spaceId: string, nodeId: string, affectsWikiLinks: boolean) {
  scheduleKnowledgeIndex(spaceId, [nodeId]);
  void refreshEnrichmentJobs();
  if (affectsWikiLinks) void invalidateSpaceWikiLinks(spaceId);
}
