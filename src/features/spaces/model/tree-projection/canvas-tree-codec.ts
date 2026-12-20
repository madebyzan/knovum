import type { RelationKind } from "../../../../shared/contracts/generated/spaces/RelationKind";
import type { TreeProjectionTone } from "../../../../shared/ui/tree-projection-geometry";
import {
  SYSTEM_OBJECT_TYPE_IDS,
  SYSTEM_OBJECT_TYPES,
  systemKnowledgeObjectKind,
} from "../knowledge/object-types";
import { isSpaceSemanticNode } from "../knowledge/semantic-node";
import type { SpaceCanvasNode } from "../nodes/canvas-node";
import type { SpaceNodePayload } from "../nodes/node-payload";
import { isSymmetricRelationKind, type SpaceRelation } from "../relations/relation";
import type { MarkdownTreeBranch, MarkdownTreeDocument } from "./markdown-tree-parser";

export interface CanvasSubtreeBranch {
  readonly node: SpaceCanvasNode;
  readonly relationKind?: RelationKind | undefined;
  readonly relationStatus?: SpaceRelation["status"] | undefined;
  readonly children: readonly CanvasSubtreeBranch[];
}

export interface CanvasSubtreeStats {
  readonly descendantCount: number;
  readonly evidenceCount: number;
  readonly contestedCount: number;
}

export interface PlannedCanvasBranchNode {
  readonly tempId: string;
  readonly parentTempId?: string | undefined;
  readonly relationKind: RelationKind;
  readonly payload: SpaceNodePayload;
  readonly position: { readonly x: number; readonly y: number };
}

export const CANVAS_TREE_HORIZONTAL_STEP_PX = 340;
export const CANVAS_TREE_VERTICAL_STEP_PX = 180;

export function relationToneForKind(
  kind: RelationKind,
  status?: SpaceRelation["status"],
): TreeProjectionTone {
  if (status === "contested") return "warning";
  if (kind === "contradicts") return "danger";
  if (kind === "supports" || kind === "answers") return "success";
  return "neutral";
}

function collectOutgoingNeighbors(
  nodeId: string,
  relations: readonly SpaceRelation[],
): Array<{ readonly targetId: string; readonly relation: SpaceRelation }> {
  const neighbors: Array<{ readonly targetId: string; readonly relation: SpaceRelation }> = [];
  for (const relation of relations) {
    if (relation.status === "invalidated") continue;
    if (relation.sourceId === nodeId) {
      neighbors.push({ targetId: relation.targetId, relation });
    } else if (isSymmetricRelationKind(relation.kind) && relation.targetId === nodeId) {
      neighbors.push({ targetId: relation.sourceId, relation });
    }
  }
  return neighbors;
}

export function extractCanvasSubtree(
  rootNodeId: string,
  nodes: readonly SpaceCanvasNode[],
  relations: readonly SpaceRelation[],
  maxDepth = 6,
): CanvasSubtreeBranch | undefined {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const rootNode = nodeById.get(rootNodeId);
  if (!rootNode) return undefined;

  const visited = new Set<string>([rootNodeId]);
  const buildBranch = (
    node: SpaceCanvasNode,
    depth: number,
    relation?: SpaceRelation,
  ): CanvasSubtreeBranch => {
    if (depth >= maxDepth) {
      return { node, relationKind: relation?.kind, relationStatus: relation?.status, children: [] };
    }
    const children: CanvasSubtreeBranch[] = [];
    for (const neighbor of collectOutgoingNeighbors(node.id, relations)) {
      if (visited.has(neighbor.targetId)) continue;
      const targetNode = nodeById.get(neighbor.targetId);
      if (!targetNode || !isSpaceSemanticNode(targetNode)) continue;
      visited.add(neighbor.targetId);
      children.push(buildBranch(targetNode, depth + 1, neighbor.relation));
    }
    return { node, relationKind: relation?.kind, relationStatus: relation?.status, children };
  };

  return buildBranch(rootNode, 0);
}

function isContestedBranch(branch: CanvasSubtreeBranch): boolean {
  return (
    branch.relationStatus === "contested" ||
    branch.relationKind === "contradicts" ||
    (branch.node.data.kind === "object" && branch.node.data.status === "contested")
  );
}

export function summarizeCanvasSubtree(branch: CanvasSubtreeBranch): CanvasSubtreeStats {
  let descendantCount = 0;
  let evidenceCount = 0;
  let contestedCount = 0;

  const walk = (current: CanvasSubtreeBranch) => {
    for (const child of current.children) {
      descendantCount += 1;
      if (
        child.node.data.kind === "object" &&
        child.node.data.objectTypeId === SYSTEM_OBJECT_TYPE_IDS.evidence
      ) {
        evidenceCount += 1;
      }
      if (isContestedBranch(child)) contestedCount += 1;
      walk(child);
    }
  };

  walk(branch);
  return { descendantCount, evidenceCount, contestedCount };
}

function extractObjectBodyText(
  objectTypeId: string,
  properties: Readonly<Record<string, string | number | boolean | null>>,
): string {
  const primaryKey = systemKnowledgeObjectKind(objectTypeId);
  const preferredField = primaryKey ? SYSTEM_OBJECT_TYPES[primaryKey].primaryField : undefined;
  const rawValue = preferredField ? properties[preferredField] : undefined;
  const primaryText = typeof rawValue === "string" ? rawValue.trim() : "";
  const otherFields = Object.entries(properties)
    .filter(([key, value]) => key !== preferredField && typeof value === "string" && value.trim())
    .map(([key, value]) => `- **${key}**: ${String(value).trim()}`);
  return [primaryText, ...otherFields].filter(Boolean).join("\n");
}

function extractNodeBodyText(node: SpaceCanvasNode): string {
  const data = node.data;
  if (data.kind === "markdown") return data.text.trim();
  if (data.kind === "note") return data.plainText.trim();
  if (data.kind === "object") return extractObjectBodyText(data.objectTypeId, data.properties);
  return data.kind === "website" ? data.description?.trim() || data.contentPreview?.trim() || data.url : "";
}

function isEvidenceOrSourceLeaf(branch: CanvasSubtreeBranch): boolean {
  if (branch.children.length > 0) return false;
  const kind = branch.node.data.kind;
  if (kind === "object") return branch.node.data.objectTypeId === SYSTEM_OBJECT_TYPE_IDS.evidence;
  return kind === "file" || kind === "website" || kind === "audio" || kind === "video";
}

function formatLeafBullet(branch: CanvasSubtreeBranch, title: string, body: string): string {
  const relationPrefix = branch.relationKind ? `[${branch.relationKind}] ` : "";
  const detail = body ? ` — ${body.replace(/\s+/gu, " ").slice(0, 180)}` : "";
  return `- ${relationPrefix}[[${title}]]${detail}`;
}

function writeCanvasBranchMarkdown(branch: CanvasSubtreeBranch, depth: number, lines: string[]) {
  const title = branch.node.data.title.trim() || "Untitled";
  const body = extractNodeBodyText(branch.node);
  if (depth > 1 && isEvidenceOrSourceLeaf(branch)) {
    lines.push(formatLeafBullet(branch, title, body));
    return;
  }

  const headingLevel = Math.min(6, Math.max(1, depth));
  const relationSuffix = depth > 1 && branch.relationKind ? ` (${branch.relationKind})` : "";
  lines.push(`${"#".repeat(headingLevel)} ${title}${relationSuffix}`);
  if (body) lines.push("", body);

  const leafItems = branch.children.filter(isEvidenceOrSourceLeaf);
  const nestedItems = branch.children.filter((child) => !isEvidenceOrSourceLeaf(child));
  if (leafItems.length > 0) {
    lines.push(
      "",
      ...leafItems.map((leaf) =>
        formatLeafBullet(leaf, leaf.node.data.title.trim() || "Untitled", extractNodeBodyText(leaf.node)),
      ),
    );
  }
  for (const nested of nestedItems) {
    lines.push("");
    writeCanvasBranchMarkdown(nested, depth + 1, lines);
  }
}

export function canvasSubtreeToMarkdown(root: CanvasSubtreeBranch): {
  readonly title: string;
  readonly markdown: string;
} {
  const title = root.node.data.title.trim() || "Untitled";
  const lines: string[] = [];
  writeCanvasBranchMarkdown(root, 1, lines);
  return {
    title,
    markdown: lines
      .join("\n")
      .replace(/\n{3,}/gu, "\n\n")
      .trim(),
  };
}

function countMarkdownLeafSlots(branch: MarkdownTreeBranch): number {
  if (!branch.children.length) return 1;
  return branch.children.reduce((sum, child) => sum + countMarkdownLeafSlots(child), 0);
}

export function markdownTreeToCanvasPlan(
  doc: MarkdownTreeDocument,
  anchorOrigin: { readonly x: number; readonly y: number },
): readonly PlannedCanvasBranchNode[] {
  const planned: PlannedCanvasBranchNode[] = [];
  const rootId = "plan-root";
  const totalSlots = Math.max(
    1,
    doc.branches.reduce((sum, branch) => sum + countMarkdownLeafSlots(branch), 0),
  );
  planned.push({
    tempId: rootId,
    relationKind: "derives-from",
    payload: { kind: "markdown", title: doc.title, text: doc.preamble },
    position: {
      x: Math.round(anchorOrigin.x),
      y: Math.round(anchorOrigin.y + ((totalSlots - 1) * CANVAS_TREE_VERTICAL_STEP_PX) / 2),
    },
  });

  let counter = 0;
  const placeBranch = (
    branch: MarkdownTreeBranch,
    parentTempId: string,
    depth: number,
    slotStart: number,
  ) => {
    const slots = countMarkdownLeafSlots(branch);
    const tempId = `plan-node-${counter}`;
    counter += 1;
    planned.push({
      tempId,
      parentTempId,
      relationKind: "derives-from",
      payload: { kind: "markdown", title: branch.title, text: branch.body },
      position: {
        x: Math.round(anchorOrigin.x + depth * CANVAS_TREE_HORIZONTAL_STEP_PX),
        y: Math.round(anchorOrigin.y + (slotStart + (slots - 1) / 2) * CANVAS_TREE_VERTICAL_STEP_PX),
      },
    });
    let childSlot = slotStart;
    for (const child of branch.children) {
      placeBranch(child, tempId, depth + 1, childSlot);
      childSlot += countMarkdownLeafSlots(child);
    }
  };

  let cursorSlot = 0;
  for (const branch of doc.branches) {
    placeBranch(branch, rootId, 1, cursorSlot);
    cursorSlot += countMarkdownLeafSlots(branch);
  }
  return planned;
}
