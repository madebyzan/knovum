import type Konva from "konva";
import { computed, onScopeDispose, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import { buildSceneTileIndex } from "../overview/spatial-tile-buckets";
import { SpatialOverviewTileCache } from "../overview/spatial-tile-cache";
import { createOverviewBitmapRegistry } from "./overview-bitmap-registry";
import { createOverviewGroupPool, syncOverviewLayerChildren } from "./overview-group-pool";
import {
  applyOverviewDragLayerOffsets,
  drawOverviewLayers,
  resetOverviewLayer,
  resolveOverviewFrameContext,
  type OverviewFrameContext,
  type OverviewFrameOptions,
} from "./overview-layer-frame";
import { partitionOverviewNodes, reconcileOverviewTiles } from "./overview-layer-sync";

interface CanvasOverviewLayerOptions extends OverviewFrameOptions {
  spaceId?: MaybeRefOrGetter<string | undefined>;
  layer: MaybeRefOrGetter<Konva.Layer | undefined>;
  contentNodeIds?: MaybeRefOrGetter<ReadonlySet<string>>;
  domRequiredIds?: MaybeRefOrGetter<ReadonlySet<string> | undefined>;
  renderingEnabled?: MaybeRefOrGetter<boolean>;
  layoutPreviewByNodeId: () => ReadonlyMap<string, CanvasNodeLayoutV1>;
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

  const isRenderingPaused = () =>
    options.renderingEnabled !== undefined && !toValue(options.renderingEnabled);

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

  function resolveTileImages(
    frame: OverviewFrameContext,
    partitioned: ReturnType<typeof partitionOverviewNodes>,
    atomicTransition: boolean,
  ): readonly Konva.Image[] {
    if (!frame.useTiles) {
      cancelBakeContinuation();
      tileCache.clear();
      return [];
    }
    const outcome = reconcileOverviewTiles({
      ...frame,
      tileCache,
      sceneTileIndex: sceneTileIndex.value,
      bitmaps,
      tileNodes: partitioned.tileNodes,
      activeIds: partitioned.activeIds,
      activeGroupIds: partitioned.activeGroupIds,
      contentNodeIds: options.contentNodeIds ? toValue(options.contentNodeIds) : undefined,
      excludedDragIds: frame.liftedDragIds,
      domRequiredIds: options.domRequiredIds ? toValue(options.domRequiredIds) : undefined,
      atomicTransition,
    });
    if (outcome.pendingBakes) scheduleBakeContinuation();
    else cancelBakeContinuation();
    return outcome.images;
  }

  function update(layer: Konva.Layer, forceSceneDraw = false) {
    if (isRenderingPaused()) {
      dirtyWhilePaused = true;
      cancelBakeContinuation();
      return;
    }
    dirtyWhilePaused = false;
    const frame = resolveOverviewFrameContext(options);
    const previews = options.layoutPreviewByNodeId();
    const hasSceneTileIndex = Boolean(sceneTileIndex.value);
    const partitioned = partitionOverviewNodes({
      ...frame,
      previews,
      hasSceneTileIndex,
      groupPool,
      dragGroupPool,
      bitmaps,
    });
    const dragTransition =
      frame.liftedDragIds !== lastLiftedDragIds || frame.wholeSceneMoving !== lastWholeSceneMoving;
    lastLiftedDragIds = frame.liftedDragIds;
    lastWholeSceneMoving = frame.wholeSceneMoving;
    const tileImages = resolveTileImages(frame, partitioned, dragTransition);
    groupPool.prune(partitioned.activeGroupIds);
    dragGroupPool.prune(partitioned.liftedGroupIds);
    bitmaps.prune(partitioned.activeIds);
    syncOverviewLayerChildren(layer, [...tileImages, ...partitioned.dynamicGroups]);
    if (frame.drag) syncOverviewLayerChildren(frame.drag, partitioned.liftedGroups);
    applyOverviewDragLayerOffsets({
      overview: layer,
      drag: frame.drag,
      translation: frame.translation,
      totalSceneNodes: frame.totalSceneNodes,
      draw: false,
    });
    const immediate = forceSceneDraw || dragTransition || frame.translation !== undefined;
    drawOverviewLayers(layer, frame.drag, immediate);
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
      const totalSceneNodes = options.scene
        ? toValue(options.scene).nodes.length
        : toValue(options.nodes).length;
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
