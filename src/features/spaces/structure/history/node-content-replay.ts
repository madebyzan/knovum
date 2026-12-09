import type { Ref } from "vue";

import { applySpaceNodeContent } from "../../canvas/core/node";
import { didNodeWikiLinksChange } from "../../model/knowledge/wikilink-target";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceNodePayload } from "../../model/nodes/node-payload";
import { areSpaceRelationsEqual, type SpaceRelation } from "../../model/relations/relation";
import type { SpaceEditSnapshot } from "../../model/structure/schema/edit-snapshot";
import { updateNodePayloadMany } from "../nodes/node-operations";
import { invalidateSpaceWikiLinks } from "../wikilinks-query";

interface MutationProjection {
  nodes: Ref<SpaceCanvasNode[]>;
  relations: Ref<SpaceRelation[]>;
  editSnapshot: Ref<SpaceEditSnapshot>;
  activeSpaceId: Ref<string | undefined>;
}

interface ContentReplayInput extends MutationProjection {
  spaceId: string;
  changes: readonly { id: string; expectedContent: SpaceNodePayload; data: SpaceNodePayload }[];
}

export async function replayNodeContent(input: ContentReplayInput) {
  const { spaceId, changes, nodes, relations, editSnapshot, activeSpaceId } = input;
  const previousById = new Map(nodes.value.map((node) => [node.id, node.data]));
  const committed = await updateNodePayloadMany(spaceId, changes);
  const relationsChanged = Boolean(
    committed.relations && !areSpaceRelationsEqual(relations.value, committed.relations),
  );
  const linksChanged = committed.nodes.some((change) =>
    didNodeWikiLinksChange(previousById.get(change.id), change.data),
  );
  if (relationsChanged || linksChanged) void invalidateSpaceWikiLinks(spaceId);
  if (activeSpaceId.value !== spaceId) return committed.nodes;
  const payloadByNodeId = new Map(committed.nodes.map((change) => [change.id, change.data]));
  nodes.value = nodes.value.map((node: SpaceCanvasNode) => {
    const data = payloadByNodeId.get(node.id);
    return data ? applySpaceNodeContent(node, data) : node;
  });
  if (relationsChanged && committed.relations) relations.value = committed.relations;
  if (committed.editSnapshot && committed.editSnapshot.editRevision > editSnapshot.value.editRevision)
    editSnapshot.value = committed.editSnapshot;
  return committed.nodes;
}
