import { clamp } from "es-toolkit";

import type { WorldBounds } from "../../model/structure/world-bounds";
import { CANVAS_REFERENCE_ZOOM } from "../core/canvas-zoom";
import type { CanvasPoint, CanvasViewport } from "../core/contracts/canvas-editor-port";
import { boundsCenter } from "./minimap-scene";

export const MINIMAP_DIMENSIONS = {
  width: 184,
  height: 112,
  padding: 8,
} as const;

const MIN_MAP_WORLD_WIDTH = 1280;
const MIN_MAP_WORLD_HEIGHT = 800;
/**
 * Minimum minimap span relative to the 100%-display-zoom viewport. Ensures sparse canvases (1–3
 * cards) still show a well-proportioned draggable viewport box (~55% of the map) instead of
 * overflowing and filling the entire minimap.
 */
const MIN_VIEWPORT_SPAN_MULTIPLIER = 1.8;
const WORLD_MARGIN_RATIO = 0.2;
const MIN_WORLD_MARGIN = 160;
const MIN_VIEWPORT_BOX_PX = 14;
const VIEWPORT_EDGE_INSET_PX = 3;
const MINIMAP_SNAP_RADIUS_PX = 8;

export interface MinimapDimensions {
  readonly width: number;
  readonly height: number;
  readonly padding: number;
}

export interface MinimapTransform {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly worldBounds: WorldBounds;
}

export interface MinimapRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface MinimapViewportProjection {
  readonly rect: MinimapRect;
  readonly intersectsMap: boolean;
  readonly offscreenIndicator?: {
    readonly x: number;
    readonly y: number;
    readonly angleDeg: number;
  };
}

/**
 * Computes a stable world-to-minimap transform anchored to content bounds plus a constant
 * reference-viewport floor so panning or zooming never rescales or jitters the minimap world,
 * while sparse canvases keep generous navigable runway around the viewport box.
 */
export function computeMinimapTransform(
  contentBounds: WorldBounds,
  dimensions: MinimapDimensions = MINIMAP_DIMENSIONS,
  hostSize?: { readonly width: number; readonly height: number },
): MinimapTransform {
  const rawWidth = Math.max(1, contentBounds.right - contentBounds.left);
  const rawHeight = Math.max(1, contentBounds.bottom - contentBounds.top);
  const margin = Math.max(MIN_WORLD_MARGIN, Math.max(rawWidth, rawHeight) * WORLD_MARGIN_RATIO);
  const minSpanWidth = hostSize
    ? Math.max(MIN_MAP_WORLD_WIDTH, (hostSize.width / CANVAS_REFERENCE_ZOOM) * MIN_VIEWPORT_SPAN_MULTIPLIER)
    : MIN_MAP_WORLD_WIDTH;
  const minSpanHeight = hostSize
    ? Math.max(MIN_MAP_WORLD_HEIGHT, (hostSize.height / CANVAS_REFERENCE_ZOOM) * MIN_VIEWPORT_SPAN_MULTIPLIER)
    : MIN_MAP_WORLD_HEIGHT;
  const spanWidth = Math.max(minSpanWidth, rawWidth + margin * 2);
  const spanHeight = Math.max(minSpanHeight, rawHeight + margin * 2);
  const center = boundsCenter(contentBounds);
  const worldBounds: WorldBounds = {
    left: center.x - spanWidth / 2,
    top: center.y - spanHeight / 2,
    right: center.x + spanWidth / 2,
    bottom: center.y + spanHeight / 2,
  };
  const innerWidth = Math.max(1, dimensions.width - dimensions.padding * 2);
  const innerHeight = Math.max(1, dimensions.height - dimensions.padding * 2);
  const scale = Math.min(innerWidth / spanWidth, innerHeight / spanHeight);
  return {
    scale,
    offsetX: dimensions.width / 2 - center.x * scale,
    offsetY: dimensions.height / 2 - center.y * scale,
    worldBounds,
  };
}

/**
 * Projects the active camera viewport into minimap pixel coordinates, clamping oversized zoomed-out
 * frames cleanly inside the minimap border and providing an offscreen beacon when panned away.
 */
export function computeMinimapViewport(
  viewport: CanvasViewport,
  hostSize: { readonly width: number; readonly height: number },
  transform: MinimapTransform,
  dimensions: MinimapDimensions = MINIMAP_DIMENSIONS,
): MinimapViewportProjection {
  const rawLeft = (-viewport.x / viewport.zoom) * transform.scale + transform.offsetX;
  const rawTop = (-viewport.y / viewport.zoom) * transform.scale + transform.offsetY;
  const rawWidth = (hostSize.width / viewport.zoom) * transform.scale;
  const rawHeight = (hostSize.height / viewport.zoom) * transform.scale;
  const width = Math.max(MIN_VIEWPORT_BOX_PX, rawWidth);
  const height = Math.max(MIN_VIEWPORT_BOX_PX, rawHeight);
  const left = rawLeft - (width - rawWidth) / 2;
  const top = rawTop - (height - rawHeight) / 2;
  const intersectsMap =
    left + width > 0 && top + height > 0 && left < dimensions.width && top < dimensions.height;
  if (intersectsMap) {
    const coversEntireMap =
      left <= VIEWPORT_EDGE_INSET_PX &&
      top <= VIEWPORT_EDGE_INSET_PX &&
      left + width >= dimensions.width - VIEWPORT_EDGE_INSET_PX &&
      top + height >= dimensions.height - VIEWPORT_EDGE_INSET_PX;
    const rect: MinimapRect = coversEntireMap
      ? {
          left: VIEWPORT_EDGE_INSET_PX,
          top: VIEWPORT_EDGE_INSET_PX,
          width: dimensions.width - VIEWPORT_EDGE_INSET_PX * 2,
          height: dimensions.height - VIEWPORT_EDGE_INSET_PX * 2,
        }
      : { left, top, width, height };
    return { rect, intersectsMap };
  }
  const centerX = rawLeft + rawWidth / 2;
  const centerY = rawTop + rawHeight / 2;
  const pad = 7;
  const angleDeg =
    (Math.atan2(centerY - dimensions.height / 2, centerX - dimensions.width / 2) * 180) / Math.PI;
  return {
    rect: { left, top, width, height },
    intersectsMap,
    offscreenIndicator: {
      x: clamp(centerX, pad, dimensions.width - pad),
      y: clamp(centerY, pad, dimensions.height - pad),
      angleDeg,
    },
  };
}

export function isPointInMinimapRect(point: CanvasPoint, rect: MinimapRect, hitSlopPx = 3): boolean {
  return (
    point.x >= rect.left - hitSlopPx &&
    point.x <= rect.left + rect.width + hitSlopPx &&
    point.y >= rect.top - hitSlopPx &&
    point.y <= rect.top + rect.height + hitSlopPx
  );
}

export function minimapPointToWorld(point: CanvasPoint, transform: MinimapTransform): CanvasPoint {
  return {
    x: (point.x - transform.offsetX) / transform.scale,
    y: (point.y - transform.offsetY) / transform.scale,
  };
}

function viewportIntersectsBounds(
  center: CanvasPoint,
  halfWidth: number,
  halfHeight: number,
  bounds: WorldBounds,
): boolean {
  return (
    bounds.right >= center.x - halfWidth &&
    bounds.left <= center.x + halfWidth &&
    bounds.bottom >= center.y - halfHeight &&
    bounds.top <= center.y + halfHeight
  );
}

function minimapDistanceToBoundsSq(
  point: CanvasPoint,
  bounds: WorldBounds,
  transform: MinimapTransform,
): number {
  const left = bounds.left * transform.scale + transform.offsetX;
  const right = bounds.right * transform.scale + transform.offsetX;
  const top = bounds.top * transform.scale + transform.offsetY;
  const bottom = bounds.bottom * transform.scale + transform.offsetY;
  const dx = point.x < left ? left - point.x : point.x > right ? point.x - right : 0;
  const dy = point.y < top ? top - point.y : point.y > bottom ? point.y - bottom : 0;
  return dx * dx + dy * dy;
}

/**
 * Resolves a minimap click/scrub point to a world target. When the raw world viewport would miss
 * all content (common on extreme-aspect-ratio 1000+ node bands where 1 minimap px spans thousands
 * of world units), snaps to the nearest node or section rendered within `MINIMAP_SNAP_RADIUS_PX`.
 */
export function resolveMinimapNavigationTarget(options: {
  readonly point: CanvasPoint;
  readonly transform: MinimapTransform;
  readonly zoom: number;
  readonly hostSize: { readonly width: number; readonly height: number };
  readonly targets: readonly WorldBounds[];
}): CanvasPoint {
  const rawWorld = minimapPointToWorld(options.point, options.transform);
  if (options.targets.length === 0) return rawWorld;
  const halfWidth = options.hostSize.width / (2 * options.zoom);
  const halfHeight = options.hostSize.height / (2 * options.zoom);
  for (const bounds of options.targets) {
    if (viewportIntersectsBounds(rawWorld, halfWidth, halfHeight, bounds)) return rawWorld;
  }
  const maxDistSq = MINIMAP_SNAP_RADIUS_PX * MINIMAP_SNAP_RADIUS_PX;
  let best: WorldBounds | undefined;
  let bestDistSq = maxDistSq;
  for (const bounds of options.targets) {
    const distSq = minimapDistanceToBoundsSq(options.point, bounds, options.transform);
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      best = bounds;
    }
  }
  return best ? boundsCenter(best) : rawWorld;
}

export function viewportCenteredAtWorld(
  worldPoint: CanvasPoint,
  zoom: number,
  hostSize: { readonly width: number; readonly height: number },
): CanvasViewport {
  return {
    x: hostSize.width / 2 - worldPoint.x * zoom,
    y: hostSize.height / 2 - worldPoint.y * zoom,
    zoom,
  };
}
