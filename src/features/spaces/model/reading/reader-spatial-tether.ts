import { clamp } from "es-toolkit";

import type { CanvasPoint, CanvasRect } from "../../canvas/core/contracts/canvas-editor-port";
import type { SpaceCanvasNode } from "../nodes/canvas-node";
import { isSymmetricRelationKind, type SpaceRelation } from "../relations/relation";

export interface SpatialTetherAnchor {
  readonly sourceNodeId: string;
  readonly targetNodeId: string;
  readonly originClientX: number;
  readonly originClientY: number;
}

export interface SpatialTetherGeometry {
  readonly svgPath: string;
  readonly originX: number;
  readonly originY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetWithinViewport: boolean;
}

export interface LineageNeighbor {
  readonly node: SpaceCanvasNode;
  readonly relation: SpaceRelation;
}

export interface NodeLineageProjection {
  readonly sources: readonly LineageNeighbor[];
  readonly derived: readonly LineageNeighbor[];
  readonly relatedCount: number;
}

const MIN_BEZIER_CONTROL_OFFSET_PX = 48;
const MAX_BEZIER_CONTROL_OFFSET_PX = 220;
const EDGE_INSET_PX = 10;
const LATIN_WORDS_PER_MINUTE = 220;
const CJK_CHARS_PER_MINUTE = 420;

/**
 * Projects a node's directed lineage neighbors (upstream sources, downstream derived nodes) and
 * symmetric related count without mutating or duplicating neighbor nodes.
 */
export function projectNodeLineage(
  nodeId: string,
  nodes: readonly SpaceCanvasNode[],
  relations: readonly SpaceRelation[],
): NodeLineageProjection {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const sources: LineageNeighbor[] = [];
  const derived: LineageNeighbor[] = [];
  const seenSources = new Set<string>();
  const seenDerived = new Set<string>();
  const seenSymmetric = new Set<string>();

  for (const relation of relations) {
    const isSourceEndpoint = relation.sourceId === nodeId;
    const isTargetEndpoint = relation.targetId === nodeId;
    if (!isSourceEndpoint && !isTargetEndpoint) continue;

    const neighborId = isSourceEndpoint ? relation.targetId : relation.sourceId;
    const neighbor = nodeById.get(neighborId);
    if (!neighbor || neighbor.id === nodeId) continue;

    if (isSymmetricRelationKind(relation.kind)) {
      seenSymmetric.add(neighbor.id);
      continue;
    }

    // Outgoing directed relation (e.g. this node "Derives from" neighbor) => neighbor is an upstream source.
    if (isSourceEndpoint) {
      if (!seenSources.has(neighbor.id)) {
        seenSources.add(neighbor.id);
        sources.push({ node: neighbor, relation });
      }
      continue;
    }

    // Incoming directed relation (neighbor "Derives from" this node) => neighbor is downstream derived.
    if (!seenDerived.has(neighbor.id)) {
      seenDerived.add(neighbor.id);
      derived.push({ node: neighbor, relation });
    }
  }

  return { sources, derived, relatedCount: seenSymmetric.size };
}

/**
 * Estimates reading time in whole minutes for mixed Latin and CJK prose.
 * Returns `undefined` for empty text.
 */
export function estimateReadingMinutes(text: string): number | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const cjkMatches = trimmed.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu);
  const cjkCount = cjkMatches?.length ?? 0;
  const withoutCjk = trimmed.replace(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu,
    " ",
  );
  const latinWords = withoutCjk.split(/\s+/u).filter(Boolean).length;
  const minutes = cjkCount / CJK_CHARS_PER_MINUTE + latinWords / LATIN_WORDS_PER_MINUTE;
  return Math.max(1, Math.round(minutes));
}

/**
 * Computes a smooth horizontal-entry cubic Bezier thread in stage-local coordinates from a reader
 * trigger point across the reader–canvas seam to a canvas node's left-center edge.
 * When the target lies outside the visible canvas bounds, clamps the endpoint gracefully to the
 * canvas viewport boundary and sets `targetWithinViewport: false`.
 */
export function computeSpatialTetherGeometry(params: {
  origin: CanvasPoint;
  target: CanvasPoint;
  canvasBounds: CanvasRect;
}): SpatialTetherGeometry {
  const { origin, target, canvasBounds } = params;
  const minX = canvasBounds.x + EDGE_INSET_PX;
  const maxX = canvasBounds.x + Math.max(EDGE_INSET_PX, canvasBounds.width - EDGE_INSET_PX);
  const minY = canvasBounds.y + EDGE_INSET_PX;
  const maxY = canvasBounds.y + Math.max(EDGE_INSET_PX, canvasBounds.height - EDGE_INSET_PX);

  const targetWithinViewport =
    target.x >= canvasBounds.x &&
    target.x <= canvasBounds.x + canvasBounds.width &&
    target.y >= canvasBounds.y &&
    target.y <= canvasBounds.y + canvasBounds.height;

  const targetX = targetWithinViewport ? target.x : clamp(target.x, minX, maxX);
  const targetY = targetWithinViewport ? target.y : clamp(target.y, minY, maxY);

  const dx = Math.abs(targetX - origin.x);
  const controlOffset = clamp(dx * 0.48, MIN_BEZIER_CONTROL_OFFSET_PX, MAX_BEZIER_CONTROL_OFFSET_PX);
  const c1x = origin.x + controlOffset;
  const c1y = origin.y;
  const c2x = targetX - controlOffset;
  const c2y = targetY;

  const svgPath = `M ${roundCoord(origin.x)} ${roundCoord(origin.y)} C ${roundCoord(c1x)} ${roundCoord(c1y)}, ${roundCoord(c2x)} ${roundCoord(c2y)}, ${roundCoord(targetX)} ${roundCoord(targetY)}`;

  return {
    svgPath,
    originX: origin.x,
    originY: origin.y,
    targetX,
    targetY,
    targetWithinViewport,
  };
}

function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}
