import type { WikiLinkBacklink } from "../../../../shared/contracts/generated/spaces/WikiLinkBacklink";
import type {
  TreeProjectionCenter,
  TreeProjectionItem,
} from "../../../../shared/ui/tree-projection-geometry";
import { isSpaceSemanticNode } from "../knowledge/semantic-node";
import type { SpaceCanvasNode } from "../nodes/canvas-node";
import { isSymmetricRelationKind, type SpaceRelation } from "../relations/relation";
import { relationToneForKind } from "./canvas-tree-codec";

export interface BidirectionalTreeProjection {
  readonly center: TreeProjectionCenter;
  readonly leftBranches: readonly TreeProjectionItem[];
  readonly rightBranches: readonly TreeProjectionItem[];
}

interface RadialMapLabels {
  readonly backlinkEdge: string;
  readonly outgoingLinkEdge: string;
  readonly unresolvedBadge: string;
  readonly contestedBadge: string;
}

const WIKILINK_RE = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/gu;

function nodeDisplayTitle(node: SpaceCanvasNode): string {
  return node.data.title.trim() || node.id;
}

function nodeBadges(node: SpaceCanvasNode, contestedLabel: string) {
  if (node.data.kind === "object" && node.data.status === "contested") {
    return [{ label: contestedLabel, tone: "warning" as const }];
  }
  return undefined;
}

function nextNeighborId(
  relation: SpaceRelation,
  nodeId: string,
  direction: "upstream" | "downstream",
): string | undefined {
  if (direction === "downstream") return relation.sourceId === nodeId ? relation.targetId : undefined;
  if (relation.targetId === nodeId) return relation.sourceId;
  if (isSymmetricRelationKind(relation.kind) && relation.sourceId === nodeId) return relation.targetId;
  return undefined;
}

interface LineageWalkContext {
  readonly nodeById: ReadonlyMap<string, SpaceCanvasNode>;
  readonly activeRelations: readonly SpaceRelation[];
  readonly maxDepth: number;
  readonly contestedBadge: string;
}

function walkLineageSide(
  focusNodeId: string,
  direction: "upstream" | "downstream",
  context: LineageWalkContext,
): TreeProjectionItem[] {
  const visited = new Set<string>([focusNodeId]);

  const walk = (nodeId: string, depth: number): TreeProjectionItem[] => {
    if (depth >= context.maxDepth) return [];
    const items: TreeProjectionItem[] = [];
    for (const relation of context.activeRelations) {
      const nextId = nextNeighborId(relation, nodeId, direction);
      if (!nextId || visited.has(nextId)) continue;
      const targetNode = context.nodeById.get(nextId);
      if (!targetNode || !isSpaceSemanticNode(targetNode)) continue;
      visited.add(nextId);
      items.push({
        id: targetNode.id,
        title: nodeDisplayTitle(targetNode),
        subtitle: targetNode.data.kind,
        edgeLabel: relation.kind,
        edgeTone: relationToneForKind(relation.kind, relation.status),
        badges: nodeBadges(targetNode, context.contestedBadge),
        children: walk(targetNode.id, depth + 1),
      });
    }
    return items;
  };

  return walk(focusNodeId, 0);
}

export function buildBidirectionalLineageProjection(
  focusNodeId: string,
  nodes: readonly SpaceCanvasNode[],
  relations: readonly SpaceRelation[],
  options: { readonly maxDepth?: number | undefined; readonly contestedBadge: string },
): BidirectionalTreeProjection | undefined {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const focusNode = nodeById.get(focusNodeId);
  if (!focusNode) return undefined;

  const context: LineageWalkContext = {
    nodeById,
    activeRelations: relations.filter((relation) => relation.status !== "invalidated"),
    maxDepth: options.maxDepth ?? 3,
    contestedBadge: options.contestedBadge,
  };

  return {
    center: {
      id: focusNode.id,
      title: nodeDisplayTitle(focusNode),
      subtitle: focusNode.data.kind,
      badges: nodeBadges(focusNode, options.contestedBadge),
    },
    leftBranches: walkLineageSide(focusNodeId, "upstream", context),
    rightBranches: walkLineageSide(focusNodeId, "downstream", context),
  };
}

export function extractOutgoingWikiLinkTargets(markdown: string): string[] {
  const seen = new Set<string>();
  const targets: string[] = [];
  for (const match of markdown.matchAll(WIKILINK_RE)) {
    const raw = (match[1] ?? "").trim();
    const normalized = raw.toLowerCase();
    if (!raw || seen.has(normalized)) continue;
    seen.add(normalized);
    targets.push(raw);
  }
  return targets;
}

export interface LocalRadialProjectionInput {
  readonly focusNode: SpaceCanvasNode;
  readonly markdown: string;
  readonly nodes: readonly SpaceCanvasNode[];
  readonly backlinks: readonly WikiLinkBacklink[];
  readonly unresolvedBacklinks: readonly WikiLinkBacklink[];
  readonly relations: readonly SpaceRelation[];
  readonly labels: RadialMapLabels;
}

function collectDirectRelationBranches(
  input: {
    readonly focusNodeId: string;
    readonly direction: "incoming" | "outgoing";
    readonly relations: readonly SpaceRelation[];
    readonly nodeById: ReadonlyMap<string, SpaceCanvasNode>;
    readonly contestedBadge: string;
  },
  seen: Set<string>,
): TreeProjectionItem[] {
  const branches: TreeProjectionItem[] = [];
  for (const relation of input.relations) {
    if (relation.status === "invalidated") continue;
    const matched =
      input.direction === "incoming"
        ? relation.targetId === input.focusNodeId
        : relation.sourceId === input.focusNodeId;
    if (!matched) continue;
    const neighborId = input.direction === "incoming" ? relation.sourceId : relation.targetId;
    if (seen.has(neighborId)) continue;
    const neighborNode = input.nodeById.get(neighborId);
    if (!neighborNode) continue;
    seen.add(neighborNode.id);
    branches.push({
      id: neighborNode.id,
      title: nodeDisplayTitle(neighborNode),
      subtitle: neighborNode.data.kind,
      edgeLabel: relation.kind,
      edgeTone: relationToneForKind(relation.kind, relation.status),
      badges: nodeBadges(neighborNode, input.contestedBadge),
      children: [],
    });
  }
  return branches;
}

function collectIncomingRadialBranches(
  input: LocalRadialProjectionInput,
  nodeById: ReadonlyMap<string, SpaceCanvasNode>,
): TreeProjectionItem[] {
  const seen = new Set<string>([input.focusNode.id]);
  const branches = collectDirectRelationBranches(
    {
      focusNodeId: input.focusNode.id,
      direction: "incoming",
      relations: input.relations,
      nodeById,
      contestedBadge: input.labels.contestedBadge,
    },
    seen,
  );

  for (const backlink of [...input.backlinks, ...input.unresolvedBacklinks]) {
    if (seen.has(backlink.sourceNodeId)) continue;
    seen.add(backlink.sourceNodeId);
    const liveNode = nodeById.get(backlink.sourceNodeId);
    branches.push({
      id: backlink.sourceNodeId,
      title: liveNode?.data.title.trim() || backlink.sourceTitle,
      subtitle: backlink.contextSnippet || undefined,
      edgeLabel: input.labels.backlinkEdge,
      edgeTone: "neutral",
      children: [],
    });
  }

  return branches;
}

function indexNodesByNormalizedTitle(nodes: readonly SpaceCanvasNode[]): Map<string, SpaceCanvasNode> {
  const byTitle = new Map<string, SpaceCanvasNode>();
  for (const node of nodes) {
    const norm = node.data.title.trim().toLowerCase();
    if (norm && !byTitle.has(norm)) byTitle.set(norm, node);
  }
  return byTitle;
}

function collectOutgoingRadialBranches(
  input: LocalRadialProjectionInput,
  nodeById: ReadonlyMap<string, SpaceCanvasNode>,
): TreeProjectionItem[] {
  const seen = new Set<string>([input.focusNode.id]);
  const branches = collectDirectRelationBranches(
    {
      focusNodeId: input.focusNode.id,
      direction: "outgoing",
      relations: input.relations,
      nodeById,
      contestedBadge: input.labels.contestedBadge,
    },
    seen,
  );
  const nodeByTitleNorm = indexNodesByNormalizedTitle(input.nodes);

  for (const targetTitle of extractOutgoingWikiLinkTargets(input.markdown)) {
    const resolved = nodeByTitleNorm.get(targetTitle.toLowerCase());
    const id = resolved?.id ?? `unresolved:${targetTitle.toLowerCase()}`;
    if (seen.has(id)) continue;
    seen.add(id);
    branches.push({
      id,
      title: resolved ? nodeDisplayTitle(resolved) : targetTitle,
      subtitle: resolved?.data.kind,
      edgeLabel: input.labels.outgoingLinkEdge,
      edgeTone: resolved ? "accent" : "warning",
      badges: resolved ? undefined : [{ label: input.labels.unresolvedBadge, tone: "warning" }],
      children: [],
    });
  }

  return branches;
}

export function buildLocalWikilinkRadialProjection(
  input: LocalRadialProjectionInput,
): BidirectionalTreeProjection {
  const nodeById = new Map(input.nodes.map((node) => [node.id, node]));
  return {
    center: {
      id: input.focusNode.id,
      title: nodeDisplayTitle(input.focusNode),
      subtitle: input.focusNode.data.kind,
    },
    leftBranches: collectIncomingRadialBranches(input, nodeById),
    rightBranches: collectOutgoingRadialBranches(input, nodeById),
  };
}
