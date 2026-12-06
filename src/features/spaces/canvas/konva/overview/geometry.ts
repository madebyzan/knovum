import type { WorldBounds } from "../../../model/structure/world-bounds";
import { canvasFrameBounds } from "../../core/canvas-snap-geometry";
import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import type { CanvasScene, CanvasSceneNode } from "../scene/canvas-scene";
import { restingRelations } from "../scene/scene-relations";

const OVERVIEW_MARGIN = 20;
/** Minimum longest side (px in logical cover coordinates) for a typical card before focusing on the densest cluster. */
const TARGET_MIN_CARD_EDGE = 38;
const MAX_FOCUS_FLOOR_SCALE = 0.22;

export interface CanvasOverviewViewport {
  x: number;
  y: number;
  scale: number;
}

export function canvasViewportThumbnail(
  viewport: CanvasViewport,
  source: { width: number; height: number },
  target: { width: number; height: number },
): CanvasOverviewViewport {
  if (source.width <= 0 || source.height <= 0) throw new Error("Canvas viewport has no drawable area");
  const scale = Math.min(target.width / source.width, target.height / source.height);
  return {
    x: (target.width - source.width * scale) / 2 + viewport.x * scale,
    y: (target.height - source.height * scale) / 2 + viewport.y * scale,
    scale: viewport.zoom * scale,
  };
}

export function canvasOverviewViewport(
  scene: CanvasScene,
  width: number,
  height: number,
): CanvasOverviewViewport {
  const nodeBoxes = scene.nodes.map((sceneNode) => ({
    sceneNode,
    bounds: canvasFrameBounds(sceneNode.layout.frame),
  }));
  const fullBounds = collectSceneBounds(scene, nodeBoxes);
  if (!fullBounds) return { x: 0, y: 0, scale: 1 };

  const fitAllScale = fitBoundsScale(fullBounds, width, height, OVERVIEW_MARGIN);
  if (nodeBoxes.length <= 1) {
    return centerBoundsAtScale(fullBounds, width, height, fitAllScale);
  }

  const focusFloorScale = readableFocusScale(nodeBoxes);
  if (fitAllScale >= focusFloorScale) {
    return centerBoundsAtScale(fullBounds, width, height, fitAllScale);
  }

  const focusedBounds = densestClusterBounds(
    nodeBoxes,
    (width - OVERVIEW_MARGIN * 2) / focusFloorScale,
    (height - OVERVIEW_MARGIN * 2) / focusFloorScale,
  );
  const focusedScale = Math.min(
    1,
    Math.max(fitBoundsScale(focusedBounds, width, height, OVERVIEW_MARGIN), focusFloorScale),
  );
  return centerBoundsAtScale(focusedBounds, width, height, focusedScale);
}

interface IndexedOverviewBox {
  sceneNode: CanvasSceneNode;
  bounds: WorldBounds;
}

function collectSceneBounds(
  scene: CanvasScene,
  nodeBoxes: readonly IndexedOverviewBox[],
): WorldBounds | null {
  return unionWorldBounds([
    ...nodeBoxes.map(({ bounds }) => bounds),
    ...scene.sectionBackdrops.map(({ bounds }) => rectToWorldBounds(bounds)),
    ...restingRelations(scene.relations).map(({ bounds }) => rectToWorldBounds(bounds)),
  ]);
}

function rectToWorldBounds(rect: { x: number; y: number; width: number; height: number }): WorldBounds {
  return { left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height };
}

function unionWorldBounds(boxes: readonly WorldBounds[]): WorldBounds | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const bounds of boxes) {
    left = Math.min(left, bounds.left);
    top = Math.min(top, bounds.top);
    right = Math.max(right, bounds.right);
    bottom = Math.max(bottom, bounds.bottom);
  }
  return left === Infinity ? null : { left, top, right, bottom };
}

function readableFocusScale(nodeBoxes: readonly IndexedOverviewBox[]): number {
  const edges = nodeBoxes
    .map(({ bounds }) => Math.max(bounds.right - bounds.left, bounds.bottom - bounds.top, 1))
    .toSorted((left, right) => left - right);
  const medianEdge = edges[Math.floor(edges.length / 2)] ?? 240;
  return Math.min(MAX_FOCUS_FLOOR_SCALE, TARGET_MIN_CARD_EDGE / medianEdge);
}

function densestClusterBounds(
  nodeBoxes: readonly IndexedOverviewBox[],
  windowWidth: number,
  windowHeight: number,
): WorldBounds {
  let bestScore = -1;
  let bestWindow: WorldBounds | undefined;
  for (const { bounds } of nodeBoxes) {
    const centerX = (bounds.left + bounds.right) / 2;
    const centerY = (bounds.top + bounds.bottom) / 2;
    const candidate: WorldBounds = {
      left: centerX - windowWidth / 2,
      top: centerY - windowHeight / 2,
      right: centerX + windowWidth / 2,
      bottom: centerY + windowHeight / 2,
    };
    const score = windowClusterScore(nodeBoxes, candidate);
    if (score > bestScore) {
      bestScore = score;
      bestWindow = candidate;
    }
  }
  const winning = bestWindow!;
  const contained = nodeBoxes.filter(({ bounds }) => {
    const cx = (bounds.left + bounds.right) / 2;
    const cy = (bounds.top + bounds.bottom) / 2;
    return cx >= winning.left && cx <= winning.right && cy >= winning.top && cy <= winning.bottom;
  });
  const selected = contained.length > 0 ? contained : nodeBoxes;
  return unionWorldBounds(selected.map(({ bounds }) => bounds))!;
}

function windowClusterScore(nodeBoxes: readonly IndexedOverviewBox[], window: WorldBounds): number {
  let score = 0;
  for (const { sceneNode, bounds } of nodeBoxes) {
    const overlapX = Math.max(0, Math.min(bounds.right, window.right) - Math.max(bounds.left, window.left));
    if (overlapX === 0) continue;
    const overlapY = Math.max(0, Math.min(bounds.bottom, window.bottom) - Math.max(bounds.top, window.top));
    if (overlapY === 0) continue;
    const area = Math.max(1, (bounds.right - bounds.left) * (bounds.bottom - bounds.top));
    const kind = sceneNode.node.data.kind;
    const visualWeight =
      kind === "image" || kind === "video" || kind === "website" || sceneNode.layout.appearance?.background
        ? 1.35
        : 1;
    score += ((overlapX * overlapY) / area) * visualWeight;
  }
  return score;
}

function fitBoundsScale(bounds: WorldBounds, width: number, height: number, margin: number): number {
  const contentWidth = Math.max(1, bounds.right - bounds.left);
  const contentHeight = Math.max(1, bounds.bottom - bounds.top);
  return Math.min((width - margin * 2) / contentWidth, (height - margin * 2) / contentHeight, 1);
}

function centerBoundsAtScale(
  bounds: WorldBounds,
  width: number,
  height: number,
  scale: number,
): CanvasOverviewViewport {
  const contentWidth = Math.max(1, bounds.right - bounds.left);
  const contentHeight = Math.max(1, bounds.bottom - bounds.top);
  return {
    x: (width - contentWidth * scale) / 2 - bounds.left * scale,
    y: (height - contentHeight * scale) / 2 - bounds.top * scale,
    scale,
  };
}
