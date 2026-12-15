import { clamp } from "es-toolkit";
import RBush, { type BBox } from "rbush";

import { canvasFrameBounds } from "../../core/canvas-snap-geometry";
import type { CanvasPoint, CanvasRect, CanvasViewport } from "../../core/contracts/canvas-editor-port";
import type { CanvasNodeFrame } from "../../core/schema/document";
import type { CanvasScene, CanvasSceneNode } from "./canvas-scene";

interface CullableNode {
  layout: { frame: CanvasNodeFrame; nodeId: string };
}

interface CullableRelation {
  bounds: CanvasRect;
  key: string;
}

interface ViewportSize {
  height: number;
  width: number;
}

interface IndexedSceneBounds extends BBox {
  id: string;
}

/** Screen-space band kept around the viewport, per side, before the index is queried. */
export interface SceneOverscan {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

const BASE_OVERSCAN_PX = 240;
/** Samples of travel the leading sides run ahead of the camera. */
const LEAD_SAMPLES = 2;
const MAX_LEAD_PX = 960;
/**
 * Caps screen-space overscan converted into world space so low-zoom panning (e.g. 50% display zoom,
 * `worldZoom = 0.36`) cannot inflate the culling band to thousands of world pixels and mount every card.
 */
const MAX_WORLD_OVERSCAN_PX = 1200;

/** Upper bound on simultaneously mounted DOM cards in dense clusters; outer cards render on overview. */
const MAX_ADMITTED_CONTENT_NODES = 48;

function lead(screenDelta: number) {
  return clamp(screenDelta * LEAD_SAMPLES, 0, MAX_LEAD_PX);
}

/**
 * Overscan for a camera that moved `travel` screen pixels since the previous sample.
 *
 * A symmetric band spends three quarters of its budget behind and beside the camera. Growing the sides the
 * camera travels towards instead gives content a runway: it enters the visible set before it reaches the
 * viewport, which is what lets node content mount within a frame budget rather than on demand. The stage
 * moves opposite to the camera, so a rising stage position travels towards smaller world coordinates.
 */
export function sceneOverscan(travel: { x: number; y: number }): SceneOverscan {
  return {
    bottom: BASE_OVERSCAN_PX + lead(-travel.y),
    left: BASE_OVERSCAN_PX + lead(travel.x),
    right: BASE_OVERSCAN_PX + lead(-travel.x),
    top: BASE_OVERSCAN_PX + lead(travel.y),
  };
}

export function createSceneVisibilityIndex(
  nodes: readonly CullableNode[],
  relations: readonly CullableRelation[],
  sections: readonly CullableRelation[],
) {
  return {
    nodes: new RBush<IndexedSceneBounds>().load(
      nodes.map(({ layout }) => {
        const frame = canvasFrameBounds(layout.frame);
        return {
          minX: frame.left,
          minY: frame.top,
          maxX: frame.right,
          maxY: frame.bottom,
          id: layout.nodeId,
        };
      }),
    ),
    sections: new RBush<IndexedSceneBounds>().load(
      sections.map(({ bounds: frame, key }) => ({ ...bounds(frame), id: key })),
    ),
    relations: new RBush<IndexedSceneBounds>().load(
      relations.map(({ bounds: frame, key }) => ({ ...bounds(frame), id: key })),
    ),
  };
}

export type SceneVisibilityIndex = ReturnType<typeof createSceneVisibilityIndex>;

function worldOverscan(screenPx: number, zoom: number) {
  return Math.min(screenPx / zoom, MAX_WORLD_OVERSCAN_PX);
}

export function visibleNodeIdsInBounds(
  index: SceneVisibilityIndex,
  viewport: CanvasViewport,
  size: ViewportSize,
  overscan: SceneOverscan = sceneOverscan({ x: 0, y: 0 }),
) {
  const left = worldOverscan(overscan.left, viewport.zoom);
  const top = worldOverscan(overscan.top, viewport.zoom);
  const right = worldOverscan(overscan.right, viewport.zoom);
  const bottom = worldOverscan(overscan.bottom, viewport.zoom);
  const visible = bounds({
    x: -viewport.x / viewport.zoom - left,
    y: -viewport.y / viewport.zoom - top,
    width: size.width / viewport.zoom + left + right,
    height: size.height / viewport.zoom + top + bottom,
  });
  return new Set(index.nodes.search(visible).map(({ id }) => id));
}

export function visibleSceneIds(
  index: SceneVisibilityIndex,
  viewport: CanvasViewport,
  size: ViewportSize,
  overscan: SceneOverscan = sceneOverscan({ x: 0, y: 0 }),
) {
  const left = worldOverscan(overscan.left, viewport.zoom);
  const top = worldOverscan(overscan.top, viewport.zoom);
  const right = worldOverscan(overscan.right, viewport.zoom);
  const bottom = worldOverscan(overscan.bottom, viewport.zoom);
  const visible = bounds({
    x: -viewport.x / viewport.zoom - left,
    y: -viewport.y / viewport.zoom - top,
    width: size.width / viewport.zoom + left + right,
    height: size.height / viewport.zoom + top + bottom,
  });
  return {
    nodes: new Set(index.nodes.search(visible).map(({ id }) => id)),
    sections: new Set(index.sections.search(visible).map(({ id }) => id)),
    relations: new Set(index.relations.search(visible).map(({ id }) => id)),
  };
}

/**
 * Resolves the topmost scene node at `worldPoint` using the spatial R-tree index, refining AABB
 * hits against each candidate's rotated frame and selecting the highest `paintOrder`.
 */
export function hitTestSceneNodes(
  index: SceneVisibilityIndex,
  scene: CanvasScene,
  worldPoint: CanvasPoint,
): CanvasSceneNode | undefined {
  const candidates = index.nodes.search({
    minX: worldPoint.x,
    minY: worldPoint.y,
    maxX: worldPoint.x,
    maxY: worldPoint.y,
  });
  let hit: CanvasSceneNode | undefined;
  for (const candidate of candidates) {
    const sceneNode = scene.nodesById.get(candidate.id);
    if (!sceneNode || !pointInFrame(worldPoint, sceneNode.layout.frame)) continue;
    if (!hit || sceneNode.paintOrder > hit.paintOrder) hit = sceneNode;
  }
  return hit;
}

function rankCandidateIdsByViewportCenter(
  candidateIds: ReadonlySet<string>,
  excludedIds: ReadonlySet<string>,
  scene: CanvasScene,
  center: CanvasPoint,
): string[] {
  const scored: { id: string; distanceSq: number }[] = [];
  for (const id of candidateIds) {
    if (excludedIds.has(id)) continue;
    const frame = scene.nodesById.get(id)?.layout.frame;
    if (!frame) continue;
    const dx = frame.x + frame.width / 2 - center.x;
    const dy = frame.y + frame.height / 2 - center.y;
    scored.push({ id, distanceSq: dx * dx + dy * dy });
  }
  scored.sort((left, right) => left.distanceSq - right.distanceSq);
  return scored.map(({ id }) => id);
}

/**
 * Orders legible DOM candidates with prioritized (selected/active) nodes first followed by nodes
 * nearest the viewport center outward, capping simultaneous mounts at `limit`. Consistent center-out
 * ordering ensures progressive card hydration always reveals what the user is looking at first.
 */
export function selectPrioritizedContentIds(options: {
  candidateIds: ReadonlySet<string>;
  scene: CanvasScene;
  viewport: CanvasViewport;
  viewportSize: ViewportSize;
  prioritizedIds: ReadonlySet<string>;
  limit?: number;
}): ReadonlySet<string> {
  const limit = options.limit ?? MAX_ADMITTED_CONTENT_NODES;
  if (options.candidateIds.size <= 1) return options.candidateIds;
  const selected = new Set<string>();
  for (const id of options.prioritizedIds) {
    if (options.candidateIds.has(id)) selected.add(id);
  }
  const remaining = limit - selected.size;
  if (remaining <= 0) return selected;
  const center: CanvasPoint = {
    x: (-options.viewport.x + options.viewportSize.width / 2) / options.viewport.zoom,
    y: (-options.viewport.y + options.viewportSize.height / 2) / options.viewport.zoom,
  };
  const ranked = rankCandidateIdsByViewportCenter(options.candidateIds, selected, options.scene, center);
  for (const id of ranked.slice(0, remaining)) selected.add(id);
  return selected;
}

function pointInFrame(point: CanvasPoint, frame: CanvasNodeFrame): boolean {
  const dx = point.x - frame.x;
  const dy = point.y - frame.y;
  if (frame.rotation === 0) {
    return dx >= 0 && dy >= 0 && dx <= frame.width && dy <= frame.height;
  }
  const radians = (-frame.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;
  return localX >= 0 && localY >= 0 && localX <= frame.width && localY <= frame.height;
}

function bounds(frame: CanvasRect): BBox {
  return { minX: frame.x, minY: frame.y, maxX: frame.x + frame.width, maxY: frame.y + frame.height };
}
