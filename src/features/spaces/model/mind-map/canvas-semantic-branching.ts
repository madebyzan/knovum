import type { RelationKind } from "../../../../shared/contracts/generated/spaces/RelationKind";
import {
  SYSTEM_OBJECT_TYPE_IDS,
  SYSTEM_OBJECT_TYPES,
  systemKnowledgeObjectKind,
} from "../knowledge/object-types";
import type { SpaceCanvasNode } from "../nodes/canvas-node";
import type { SpaceNodePayload } from "../nodes/node-payload";
import { CANVAS_TREE_HORIZONTAL_STEP_PX, CANVAS_TREE_VERTICAL_STEP_PX } from "./canvas-tree-codec";

export interface SemanticBranchDefault {
  readonly relationKind: RelationKind;
  readonly payload: SpaceNodePayload;
}

const DEFAULT_BRANCH_WIDTH_PX = 280;
const DEFAULT_BRANCH_HEIGHT_PX = 140;

export function resolveSemanticBranchDefault(
  parentNode: SpaceCanvasNode,
  options: { readonly defaultTitle: string; readonly contradict?: boolean | undefined },
): SemanticBranchDefault {
  if (parentNode.data.kind === "object") {
    const kind = systemKnowledgeObjectKind(parentNode.data.objectTypeId);
    if (kind === "question") {
      return {
        relationKind: "answers",
        payload: {
          kind: "object",
          title: options.defaultTitle,
          objectTypeId: SYSTEM_OBJECT_TYPE_IDS.claim,
          status: SYSTEM_OBJECT_TYPES.claim.status,
          properties: { statement: "" },
        },
      };
    }
    if (kind === "claim" || kind === "decision") {
      return {
        relationKind: kind === "decision" ? "depends-on" : options.contradict ? "contradicts" : "supports",
        payload: {
          kind: "object",
          title: options.defaultTitle,
          objectTypeId: SYSTEM_OBJECT_TYPE_IDS.evidence,
          status: SYSTEM_OBJECT_TYPES.evidence.status,
          properties: { observation: "" },
        },
      };
    }
    return {
      relationKind: options.contradict ? "contradicts" : "supports",
      payload: {
        kind: "object",
        title: options.defaultTitle,
        objectTypeId: SYSTEM_OBJECT_TYPE_IDS.claim,
        status: SYSTEM_OBJECT_TYPES.claim.status,
        properties: { statement: "" },
      },
    };
  }

  return {
    relationKind: options.contradict ? "contradicts" : "derives-from",
    payload: {
      kind: "markdown",
      title: options.defaultTitle,
      text: "",
    },
  };
}

function overlapsExisting(
  candidate: { readonly x: number; readonly y: number },
  existingNodes: readonly SpaceCanvasNode[],
): boolean {
  return existingNodes.some(
    (node) =>
      Math.abs(node.initialPosition.x - candidate.x) < DEFAULT_BRANCH_WIDTH_PX * 0.75 &&
      Math.abs(node.initialPosition.y - candidate.y) < DEFAULT_BRANCH_HEIGHT_PX * 0.75,
  );
}

export function computeIncrementalBranchPosition(
  anchorNode: SpaceCanvasNode,
  mode: "child" | "sibling",
  existingNodes: readonly SpaceCanvasNode[],
): { readonly x: number; readonly y: number } {
  const baseX =
    mode === "child"
      ? anchorNode.initialPosition.x + CANVAS_TREE_HORIZONTAL_STEP_PX
      : anchorNode.initialPosition.x;
  let candidateY =
    mode === "child"
      ? anchorNode.initialPosition.y
      : anchorNode.initialPosition.y + CANVAS_TREE_VERTICAL_STEP_PX;

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const candidate = { x: Math.round(baseX), y: Math.round(candidateY) };
    if (!overlapsExisting(candidate, existingNodes)) return candidate;
    candidateY += CANVAS_TREE_VERTICAL_STEP_PX;
  }
  return { x: Math.round(baseX), y: Math.round(candidateY) };
}
