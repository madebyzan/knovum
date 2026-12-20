import type { RelationKind } from "../../../shared/contracts/generated/spaces/RelationKind";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import {
  computeIncrementalBranchPosition,
  resolveSemanticBranchDefault,
} from "../model/tree-projection/canvas-semantic-branching";
import { canvasSubtreeToMarkdown, extractCanvasSubtree } from "../model/tree-projection/canvas-tree-codec";
import { openSpaceNode } from "../session/canvas/selection-actions";
import type { useSpaceStore } from "../session/space-store";

type SpaceStore = ReturnType<typeof useSpaceStore>;

export interface BranchCanvasNodeOptions {
  readonly mode: "child" | "sibling";
  readonly defaultTitle: string;
  readonly contradict?: boolean | undefined;
}

function resolveSiblingParent(
  store: SpaceStore,
  anchorNode: SpaceCanvasNode,
): { readonly parentId: string; readonly relationKind: RelationKind } | undefined {
  const incoming = store.relations.find(
    (relation) => relation.status !== "invalidated" && relation.targetId === anchorNode.id,
  );
  if (!incoming) return undefined;
  return { parentId: incoming.sourceId, relationKind: incoming.kind };
}

export async function branchCanvasNode(
  store: SpaceStore,
  anchorNode: SpaceCanvasNode,
  options: BranchCanvasNodeOptions,
): Promise<SpaceCanvasNode | undefined> {
  const siblingParent = options.mode === "sibling" ? resolveSiblingParent(store, anchorNode) : undefined;
  const semanticOriginNode = siblingParent
    ? (store.nodeById.get(siblingParent.parentId) ?? anchorNode)
    : anchorNode;
  const branchPlan = resolveSemanticBranchDefault(semanticOriginNode, {
    defaultTitle: options.defaultTitle,
    contradict: options.contradict,
  });
  const position = computeIncrementalBranchPosition(anchorNode, options.mode, store.nodes);
  const created = await store.addContent(branchPlan.payload, position, { reveal: true });
  const createdNode = created[0];
  if (!createdNode) return undefined;

  const relationSourceId = siblingParent?.parentId ?? anchorNode.id;
  const relationKind = siblingParent?.relationKind ?? branchPlan.relationKind;
  await store.createRelation(relationSourceId, createdNode.id, relationKind);
  return createdNode;
}

export async function weaveCanvasTreeToMarkdown(
  store: SpaceStore,
  rootNode: SpaceCanvasNode,
  options: { readonly titleSuffix?: string | undefined } = {},
): Promise<SpaceCanvasNode | undefined> {
  const subtree = extractCanvasSubtree(rootNode.id, store.nodes, store.relations);
  if (!subtree) return undefined;
  const { title, markdown } = canvasSubtreeToMarkdown(subtree);
  const noteTitle = options.titleSuffix ? `${title} ${options.titleSuffix}` : title;
  const position = computeIncrementalBranchPosition(rootNode, "child", store.nodes);
  const created = await store.addContent({ kind: "markdown", title: noteTitle, text: markdown }, position, {
    reveal: false,
  });
  const createdNode = created[0];
  if (!createdNode) return undefined;
  await store.createRelation(rootNode.id, createdNode.id, "derives-from");
  await openSpaceNode(createdNode);
  return createdNode;
}
