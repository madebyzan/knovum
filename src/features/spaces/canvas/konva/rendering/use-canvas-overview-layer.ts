import type Konva from "konva";
import { computed, onScopeDispose, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasDragTranslation } from "../interaction/drag-translation";
import { CONTENT_IMAGE_MAX_EDGE_PX, OVERVIEW_IMAGE_MAX_EDGE_PX } from "../overview/assets";
import { buildSceneTileIndex, OVERVIEW_TILE_NODE_THRESHOLD } from "../overview/spatial-tile-buckets";
import { SpatialOverviewTileCache } from "../overview/spatial-tile-cache";
import type { CanvasScene, CanvasSceneNode } from "../scene/canvas-scene";
import { showsNodeContent } from "../scene/content-legibility";
import { createOverviewBitmapRegistry } from "./overview-bitmap-registry";
import { createOverviewGroupPool, syncOverviewLayerChildren } from "./overview-group-pool";
import {
  applyOverviewDragLayerOffsets,
  partitionOverviewNodes,
  reconcileOverviewTiles,
  resetOverviewLayer,
} from "./overview-layer-sync";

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
 * `1024x1024` world-space tiles via `SpatialOverviewTileCache`. Switching `spaceId` synchronously
 * purges all tile caches, group pools, bitmaps, and attached Konva children so zero pixels from an
 * outgoing Space can ever bleed into the incoming Space.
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

  const isRenderingPaused = () => options.renderingEnabled !== undefined && !toValue(options.renderingEnabled);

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
    resetOverviewLayer(toValue(options.layer));
    resetOverviewLayer(options.dragLayer ? toValue(options.dragLayer) : undefined);
    dirtyWhilePaused = isRenderingPaused();
  }

  function update(layer: Konva.Layer, forceSceneDraw = false) {
    if (isRenderingPaused()) {
      dirtyWhilePaused = true;
      cancelBakeContinuation();
      return;
    }
    dirtyWhilePaused = false;
    const focusIds = toValue(options.focusNodeIds);
    const selectedIds = toValue(options.selectedNodeIds);
    const palette = toValue(options.palette);
    const zoom = toValue(options.zoom);
    const maxEdge = showsNodeContent(zoom) ? CONTENT_IMAGE_MAX_EDGE_PX : OVERVIEW_IMAGE_MAX_EDGE_PX;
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

    const partitioned = partitionOverviewNodes({
      nodes,
      previews: options.layoutPreviewByNodeId(),
      focusIds,
      selectedIds,
      palette,
      zoom,
      useTiles,
      hasSceneTileIndex: Boolean(sceneTileIndex.value),
      liftedDragIds,
      allowDecode,
      maxEdge,
      groupPool,
      dragGroupPool,
      bitmaps,
    });

    const dragTransition = liftedDragIds !== lastLiftedDragIds || wholeSceneMoving !== lastWholeSceneMoving;
    lastLiftedDragIds = liftedDragIds;
    lastWholeSceneMoving = wholeSceneMoving;

    let tileImages: readonly Konva.Image[] = [];
    if (!useTiles) {
      cancelBakeContinuation();
      tileCache.clear();
    } else {
      const outcome = reconcileOverviewTiles({
        tileCache,
        sceneTileIndex: sceneTileIndex.value,
        bitmaps,
        nodes,
        tileNodes: partitioned.tileNodes,
        activeIds: partitioned.activeIds,
        activeGroupIds: partitioned.activeGroupIds,
        contentNodeIds: options.contentNodeIds ? toValue(options.contentNodeIds) : undefined,
        excludedDragIds: liftedDragIds,
        domRequiredIds: options.domRequiredIds ? toValue(options.domRequiredIds) : undefined,
        focusIds,
        selectedIds,
        palette,
        zoom,
        allowDecode,
        atomicTransition: dragTransition,
        maxEdge,
      });
      if (outcome.pendingBakes) scheduleBakeContinuation();
      else cancelBakeContinuation();
      tileImages = outcome.images;
    }

    groupPool.prune(partitioned.activeGroupIds);
    dragGroupPool.prune(partitioned.liftedGroupIds);
    bitmaps.prune(partitioned.activeIds);
    syncOverviewLayerChildren(layer, [...tileImages, ...partitioned.dynamicGroups]);
    if (drag) syncOverviewLayerChildren(drag, partitioned.liftedGroups);
    applyOverviewDragLayerOffsets({ overview: layer, drag, translation, totalSceneNodes, draw: false });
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
      () => (toValue(options.focusNodeIds).size > 0 ? toValue(options.selectedNodeIds) : undefined),
    ],
    ([layer]) => layer && update(layer),
    { flush: "post", immediate: true },
  );
  watch(
    () => (options.dragTranslation ? toValue(options.dragTranslation) : undefined),
    (translation) => {
      if (translation === undefined) return;
      const totalSceneNodes = options.scene ? toValue(options.scene).nodes.length : toValue(options.nodes).length;
      applyOverviewDragLayerOffsets({
        overview: toValue(options.layer),
        drag: options.dragLayer ? toValue(options.dragLayer) : undefined,
        translation,
        totalSceneNodes,
        draw: true,
      });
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
