import type Konva from "konva";
import { computed, onScopeDispose, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasDragTranslation } from "../interaction/drag-translation";
import { canvasOverviewImageSource, CONTENT_IMAGE_EDGE, OVERVIEW_IMAGE_EDGE } from "../overview/assets";
import { canvasOverviewLabelled } from "../overview/nodes";
import {
  buildSceneTileIndex,
  buildVisibleSceneTileBuckets,
  OVERVIEW_TILE_NODE_THRESHOLD,
  type OverviewTileNode,
} from "../overview/spatial-tile-buckets";
import { SpatialOverviewTileCache } from "../overview/spatial-tile-cache";
import type { CanvasScene, CanvasSceneNode } from "../scene/canvas-scene";
import { showsNodeContent } from "../scene/content-legibility";
import { canvasFocusNodeOpacity } from "../scene/focus-dimming";
import { createOverviewBitmapRegistry } from "./overview-bitmap-registry";
import {
  createOverviewGroupPool,
  syncOverviewLayerChildren,
  type OverviewDrawing,
} from "./overview-group-pool";

/** Caps synchronous offscreen tile bakes per animation frame while the user is actively panning. */
const PAN_MAX_TILE_BAKES_PER_FRAME = 2;
/** Caps synchronous tile bakes per frame on initial/settled renders (tiles are <=1024px, fast to bake). */
const SETTLED_MAX_TILE_BAKES_PER_FRAME = 6;

interface CanvasOverviewLayerOptions {
  spaceId?: MaybeRefOrGetter<string | undefined>;
  layer: MaybeRefOrGetter<Konva.Layer | undefined>;
  dragLayer?: MaybeRefOrGetter<Konva.Layer | undefined>;
  dragTranslation?: MaybeRefOrGetter<CanvasDragTranslation | undefined>;
  nodes: MaybeRefOrGetter<readonly CanvasSceneNode[]>;
  scene?: MaybeRefOrGetter<CanvasScene>;
  contentNodeIds?: MaybeRefOrGetter<ReadonlySet<string>>;
  domRequiredIds?: MaybeRefOrGetter<ReadonlySet<string> | undefined>;
  renderingEnabled?: MaybeRefOrGetter<boolean>;
  panning?: MaybeRefOrGetter<boolean>;
  layoutPreviewByNodeId: () => ReadonlyMap<string, CanvasNodeLayoutV1>;
  palette: MaybeRefOrGetter<CanvasPalette>;
  zoom: MaybeRefOrGetter<number>;
  focusNodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
  selectedNodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
}

/**
 * Draws the visible nodes that do not mount their content as their overview, on one Konva layer.
 *
 * Large scenes (`>= OVERVIEW_TILE_NODE_THRESHOLD`) bake static nodes into memory-budgeted
 * `1024x1024` world-space tiles via `SpatialOverviewTileCache`, pausing new overview image
 * decodes and time-slicing tile bakes while actively panning so moving into dense clusters
 * never stalls.
 *
 * Switching `spaceId` synchronously purges all tile caches, group pools, bitmaps, and attached
 * Konva children so zero pixels from an outgoing Space can ever bleed into the incoming Space.
 */
export function useCanvasOverviewLayer(options: CanvasOverviewLayerOptions) {
  const groupPool = createOverviewGroupPool();
  const dragGroupPool = createOverviewGroupPool();
  const tileCache = new SpatialOverviewTileCache();
  const sceneTileIndex = computed(() =>
    options.scene ? buildSceneTileIndex(toValue(options.scene).nodes) : undefined,
  );
  let disposed = false;
  let dirtyWhilePaused = false;
  let lastLiftedDragIds: ReadonlySet<string> | undefined;
  let lastWholeSceneMoving = false;
  let bakeContinuationFrame: number | undefined;

  function isRenderingPaused(): boolean {
    return options.renderingEnabled !== undefined && !toValue(options.renderingEnabled);
  }

  const bitmaps = createOverviewBitmapRegistry({
    isPanning: () => Boolean(toValue(options.panning)),
    onCoalescedArrival: () => {
      if (isRenderingPaused()) {
        dirtyWhilePaused = true;
        return;
      }
      const layer = toValue(options.layer);
      if (layer) update(layer);
    },
  });

  function cancelBakeContinuation() {
    if (bakeContinuationFrame === undefined) return;
    cancelAnimationFrame(bakeContinuationFrame);
    bakeContinuationFrame = undefined;
  }

  function scheduleBakeContinuation() {
    if (disposed || isRenderingPaused() || bakeContinuationFrame !== undefined) return;
    bakeContinuationFrame = requestAnimationFrame(() => {
      bakeContinuationFrame = undefined;
      if (disposed) return;
      if (isRenderingPaused()) {
        dirtyWhilePaused = true;
        return;
      }
      const layer = toValue(options.layer);
      if (layer) update(layer, true);
    });
  }

  function resetForSpaceSwitch() {
    lastLiftedDragIds = undefined;
    lastWholeSceneMoving = false;
    cancelBakeContinuation();
    tileCache.clear();
    const empty = new Set<string>();
    groupPool.prune(empty);
    dragGroupPool.prune(empty);
    bitmaps.prune(empty);
    const layer = toValue(options.layer);
    if (layer) {
      layer.position({ x: 0, y: 0 });
      syncOverviewLayerChildren(layer, []);
      layer.drawScene();
    }
    const drag = options.dragLayer ? toValue(options.dragLayer) : undefined;
    if (drag) {
      drag.position({ x: 0, y: 0 });
      syncOverviewLayerChildren(drag, []);
      drag.drawScene();
    }
    dirtyWhilePaused = isRenderingPaused();
  }

  function drawingOf(
    sceneNode: CanvasSceneNode,
    previews: ReadonlyMap<string, CanvasNodeLayoutV1>,
  ): OverviewDrawing {
    const layout = previews.get(sceneNode.node.id) ?? sceneNode.layout;
    const drawn = layout === sceneNode.layout ? sceneNode : { ...sceneNode, layout };
    return {
      sceneNode: drawn,
      palette: toValue(options.palette),
      labelled: canvasOverviewLabelled(drawn, toValue(options.zoom)),
      placeholder: false,
      source: canvasOverviewImageSource(sceneNode),
    };
  }

  function reconcileTiles(params: {
    useTiles: boolean;
    nodes: readonly CanvasSceneNode[];
    tileNodes: readonly OverviewTileNode[];
    activeIds: Set<string>;
    activeGroupIds: ReadonlySet<string>;
    excludedDragIds: ReadonlySet<string> | undefined;
    allowDecode: boolean;
    atomicTransition: boolean;
    maxEdge: number;
    domRequiredIds: ReadonlySet<string> | undefined;
  }): readonly Konva.Image[] {
    if (!params.useTiles) {
      cancelBakeContinuation();
      tileCache.clear();
      return [];
    }
    const palette = toValue(options.palette);
    const zoom = toValue(options.zoom);
    const maxBakes = params.atomicTransition
      ? Number.POSITIVE_INFINITY
      : params.allowDecode
        ? SETTLED_MAX_TILE_BAKES_PER_FRAME
        : PAN_MAX_TILE_BAKES_PER_FRAME;
    const tileIndex = sceneTileIndex.value;
    const excludedIds = new Set([...(toValue(options.contentNodeIds) ?? []), ...params.activeGroupIds]);
    if (params.excludedDragIds) {
      for (const id of params.excludedDragIds) excludedIds.add(id);
    }
    const outcome = tileIndex
      ? tileCache.syncTileBuckets(
          buildVisibleSceneTileBuckets({
            visibleNodes: params.nodes,
            tileIndex,
            excludedIds,
            placeholder: false,
            domRequiredIds: params.domRequiredIds,
            focusIds: toValue(options.focusNodeIds),
            selectedIds: toValue(options.selectedNodeIds),
            activeIds: params.activeIds,
            resolveImage: (nodeId, source) =>
              bitmaps.resolve(nodeId, source, { allowDecode: params.allowDecode, maxEdge: params.maxEdge }),
          }),
          palette,
          zoom,
          maxBakes,
        )
      : tileCache.sync(params.tileNodes, palette, zoom, maxBakes);
    if (outcome.pendingBakes) scheduleBakeContinuation();
    else cancelBakeContinuation();
    return outcome.images;
  }

  function applyDragLayerOffsets(translation: CanvasDragTranslation | undefined, draw = true) {
    const overview = toValue(options.layer);
    const drag = options.dragLayer ? toValue(options.dragLayer) : undefined;
    const totalSceneNodes = options.scene
      ? toValue(options.scene).nodes.length
      : toValue(options.nodes).length;
    const wholeSceneMoving =
      translation !== undefined && totalSceneNodes > 0 && translation.nodeIds.size >= totalSceneNodes;
    if (overview) {
      const targetX = wholeSceneMoving ? translation.dx : 0;
      const targetY = wholeSceneMoving ? translation.dy : 0;
      if (overview.x() !== targetX || overview.y() !== targetY) {
        overview.position({ x: targetX, y: targetY });
        if (draw) overview.drawScene();
      }
    }
    if (drag) {
      const targetX = translation && !wholeSceneMoving ? translation.dx : 0;
      const targetY = translation && !wholeSceneMoving ? translation.dy : 0;
      if (drag.x() !== targetX || drag.y() !== targetY) {
        drag.position({ x: targetX, y: targetY });
        if (draw) drag.drawScene();
      }
    }
  }

  function update(layer: Konva.Layer, forceSceneDraw = false) {
    if (isRenderingPaused()) {
      dirtyWhilePaused = true;
      cancelBakeContinuation();
      return;
    }
    dirtyWhilePaused = false;
    const previews = options.layoutPreviewByNodeId();
    const focusIds = toValue(options.focusNodeIds);
    const selectedIds = toValue(options.selectedNodeIds);
    const domRequiredIds = options.domRequiredIds ? toValue(options.domRequiredIds) : undefined;
    const zoom = toValue(options.zoom);
    const showsContent = showsNodeContent(zoom);
    const maxEdge = showsContent ? CONTENT_IMAGE_EDGE : OVERVIEW_IMAGE_EDGE;
    const nodes = toValue(options.nodes);
    const allowDecode = !toValue(options.panning);
    const totalSceneNodes = options.scene ? toValue(options.scene).nodes.length : nodes.length;
    const useTiles = totalSceneNodes >= OVERVIEW_TILE_NODE_THRESHOLD;
    const drag = options.dragLayer ? toValue(options.dragLayer) : undefined;
    const translation = options.dragTranslation ? toValue(options.dragTranslation) : undefined;
    const wholeSceneMoving =
      translation !== undefined && totalSceneNodes > 0 && translation.nodeIds.size >= totalSceneNodes;
    const liftedDragIds =
      drag && translation && !wholeSceneMoving && translation.nodeIds.size > 0
        ? translation.nodeIds
        : undefined;

    const activeIds = new Set<string>();
    const tileNodes: OverviewTileNode[] = [];
    const dynamicGroups: Konva.Group[] = [];
    const activeGroupIds = new Set<string>();
    const liftedGroups: Konva.Group[] = [];
    const liftedGroupIds = new Set<string>();

    for (const sceneNode of nodes) {
      const nodeId = sceneNode.node.id;
      const opacity = canvasFocusNodeOpacity(nodeId, focusIds, selectedIds);

      if (liftedDragIds?.has(nodeId)) {
        activeIds.add(nodeId);
        const drawing = drawingOf(sceneNode, previews);
        const image = bitmaps.resolve(nodeId, drawing.source, { allowDecode, maxEdge });
        const { frame } = drawing.sceneNode.layout;
        const group = dragGroupPool.sync(nodeId, drawing, image);
        group.setAttrs({ x: frame.x, y: frame.y, rotation: frame.rotation, opacity });
        liftedGroups.push(group);
        liftedGroupIds.add(nodeId);
        continue;
      }

      const isDynamic = !useTiles || previews.has(nodeId) || (focusIds.size > 0 && opacity === 1);
      if (!isDynamic) {
        if (!sceneTileIndex.value) {
          activeIds.add(nodeId);
          const image = bitmaps.resolve(nodeId, canvasOverviewImageSource(sceneNode), {
            allowDecode,
            maxEdge,
          });
          tileNodes.push({ sceneNode, image, opacity, placeholder: false });
        }
        continue;
      }
      activeIds.add(nodeId);
      const drawing = drawingOf(sceneNode, previews);
      const image = bitmaps.resolve(nodeId, drawing.source, { allowDecode, maxEdge });
      const { frame } = drawing.sceneNode.layout;
      const group = groupPool.sync(nodeId, drawing, image);
      group.setAttrs({ x: frame.x, y: frame.y, rotation: frame.rotation, opacity });
      dynamicGroups.push(group);
      activeGroupIds.add(nodeId);
    }

    // Treat both lifted-subset drag transitions AND whole-scene (`Cmd+A`) drag transitions as
    // atomic so drop settlement bakes all visible tiles synchronously before painting.
    const dragTransition = liftedDragIds !== lastLiftedDragIds || wholeSceneMoving !== lastWholeSceneMoving;
    lastLiftedDragIds = liftedDragIds;
    lastWholeSceneMoving = wholeSceneMoving;
    const tileImages = reconcileTiles({
      useTiles,
      nodes,
      tileNodes,
      activeIds,
      activeGroupIds,
      excludedDragIds: liftedDragIds,
      allowDecode,
      atomicTransition: dragTransition,
      maxEdge,
      domRequiredIds,
    });
    groupPool.prune(activeGroupIds);
    dragGroupPool.prune(liftedGroupIds);
    bitmaps.prune(activeIds);
    syncOverviewLayerChildren(layer, [...tileImages, ...dynamicGroups]);
    if (drag) syncOverviewLayerChildren(drag, liftedGroups);
    applyDragLayerOffsets(translation, false);
    if (forceSceneDraw || dragTransition || translation !== undefined) {
      layer.drawScene();
      drag?.drawScene();
    } else {
      layer.batchDraw();
      drag?.batchDraw();
    }
  }

  if (options.spaceId !== undefined) {
    watch(
      () => toValue(options.spaceId),
      (next, prev) => {
        if (next !== prev) resetForSpaceSwitch();
      },
      { flush: "sync" },
    );
  }
  watch(
    [
      () => toValue(options.layer),
      () => (options.dragLayer ? toValue(options.dragLayer) : undefined),
      // Only re-sync lifted/whole-scene drag state when the moving ID set changes (start/end of drag), never per (dx, dy) frame.
      () => (options.dragTranslation ? toValue(options.dragTranslation)?.nodeIds : undefined),
      () => toValue(options.nodes),
      () => (options.scene ? toValue(options.scene) : undefined),
      () => (options.contentNodeIds ? toValue(options.contentNodeIds) : undefined),
      () => (options.domRequiredIds ? toValue(options.domRequiredIds) : undefined),
      () => Boolean(toValue(options.panning)),
      () => {
        const previews = options.layoutPreviewByNodeId();
        return previews.size === 0 ? 0 : [...previews.entries()];
      },
      () => toValue(options.palette),
      () => toValue(options.zoom),
      () => toValue(options.focusNodeIds),
      // `selectedNodeIds` only affects overview opacity while Focus Mode is active.
      () => (toValue(options.focusNodeIds).size > 0 ? toValue(options.selectedNodeIds) : undefined),
    ],
    ([layer]) => layer && update(layer),
    { flush: "post", immediate: true },
  );
  watch(
    () => (options.dragTranslation ? toValue(options.dragTranslation) : undefined),
    (translation) => {
      // Only apply live drag offsets synchronously while moving. On drop (`undefined`), let
      // `update(layer)` in `flush: "post"` reset layer offsets atomically with the new scene/tiles
      // so neither overviewLayer nor dragLayer can snap back to pre-drag coordinates for 1 frame.
      if (translation !== undefined) applyDragLayerOffsets(translation, true);
    },
    { flush: "sync" },
  );
  watch(
    () => (options.renderingEnabled === undefined ? true : toValue(options.renderingEnabled)),
    (enabled) => {
      if (!enabled) {
        if (bakeContinuationFrame !== undefined) dirtyWhilePaused = true;
        cancelBakeContinuation();
        return;
      }
      if (!dirtyWhilePaused) return;
      const layer = toValue(options.layer);
      if (layer) update(layer, true);
    },
    { flush: "post" },
  );
  onScopeDispose(() => {
    disposed = true;
    cancelBakeContinuation();
    tileCache.clear();
    groupPool.dispose();
    dragGroupPool.dispose();
    bitmaps.dispose();
  });
}
