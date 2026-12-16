import type Konva from "konva";
import { computed, onScopeDispose, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasDragTranslation } from "../interaction/drag-translation";
import { buildSceneTileIndex } from "../overview/spatial-tile-buckets";
import { SpatialOverviewTileCache } from "../overview/spatial-tile-cache";
import { createOverviewBitmapRegistry } from "./overview-bitmap-registry";
import { createOverviewGroupPool, syncOverviewLayerChildren } from "./overview-group-pool";
import {
  applyOverviewDragLayerOffsets,
  createOverviewTransitionTracker,
  createOverviewWatchSources,
  drawOverviewLayers,
  resetOverviewLayer,
  resolveOverviewFrameContext,
  type OverviewFrameContext,
  type OverviewLayerWatchOptions,
} from "./overview-layer-frame";
import {
  PAN_MAX_TILE_BAKES_PER_FRAME,
  partitionOverviewNodes,
  reconcileOverviewTiles,
} from "./overview-layer-sync";

interface CanvasOverviewLayerOptions extends OverviewLayerWatchOptions {
  spaceId?: MaybeRefOrGetter<string | undefined>;
  domRequiredIds?: MaybeRefOrGetter<ReadonlySet<string> | undefined>;
  renderingEnabled?: MaybeRefOrGetter<boolean>;
}

/**
 * Draws the visible nodes that do not mount their content as their overview, on one Konva layer.
 *
 * Large scenes (`>= OVERVIEW_TILE_NODE_THRESHOLD`) bake static nodes into memory-budgeted
 * `1024x1024` world-space tiles via `SpatialOverviewTileCache`. Drag translations subscribe
 * imperatively to `dragChannel`: frame 1 lifts moving nodes atomically onto `dragLayer` and
 * subsequent pointermove frames translate `dragLayer` in O(1) without re-running Vue watchers.
 */
export function useCanvasOverviewLayer(options: CanvasOverviewLayerOptions) {
  const groupPool = createOverviewGroupPool();
  const dragGroupPool = createOverviewGroupPool();
  const tileCache = new SpatialOverviewTileCache();
  const transitions = createOverviewTransitionTracker();
  if (options.spaceId !== undefined) tileCache.setScope(toValue(options.spaceId) ?? "");
  const sceneTileIndex = computed(() =>
    options.scene ? buildSceneTileIndex(toValue(options.scene).nodes) : undefined,
  );
  let disposed = false;
  let dirtyWhilePaused = false;
  let spaceSwitchPendingDraw = false;
  let lastDragNodeIds: ReadonlySet<string> | undefined;
  let bakeContinuationFrame: number | undefined;
  let stopObservingDrag: (() => void) | undefined;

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

  function resetForSpaceSwitch(nextSpaceId: string | undefined) {
    transitions.reset();
    lastDragNodeIds = undefined;
    spaceSwitchPendingDraw = true;
    cancelBakeContinuation();
    tileCache.setScope(nextSpaceId ?? "");
    const empty = new Set<string>();
    groupPool.prune(empty);
    dragGroupPool.prune(empty);
    bitmaps.prune(empty);
    resetOverviewLayer(toValue(options.layer));
    resetOverviewLayer(options.dragLayer ? toValue(options.dragLayer) : undefined);
    dirtyWhilePaused = isRenderingPaused();
  }

  function resolveTileImages(input: {
    frame: OverviewFrameContext;
    partitioned: ReturnType<typeof partitionOverviewNodes>;
    placeholderIds: ReadonlySet<string> | undefined;
    atomicTransition: boolean;
    maxBakesOverride: number | undefined;
  }): readonly Konva.Image[] {
    const { frame, partitioned, placeholderIds, atomicTransition, maxBakesOverride } = input;
    if (!frame.useTiles) {
      cancelBakeContinuation();
      tileCache.clearCurrentScope();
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
      placeholderIds,
      excludedDragIds: frame.liftedDragIds,
      domRequiredIds: options.domRequiredIds ? toValue(options.domRequiredIds) : undefined,
      atomicTransition,
      maxBakesOverride,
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
    const isSpaceSwitchFrame = spaceSwitchPendingDraw;
    spaceSwitchPendingDraw = false;
    const frame = resolveOverviewFrameContext(options);
    const previews = options.layoutPreviewByNodeId();
    const placeholderIds = options.targetContentNodeIds ? toValue(options.targetContentNodeIds) : undefined;
    const contentNodeIds = options.contentNodeIds ? toValue(options.contentNodeIds) : undefined;
    const partitioned = partitionOverviewNodes({
      ...frame,
      previews,
      hasSceneTileIndex: Boolean(sceneTileIndex.value),
      placeholderIds,
      groupPool,
      dragGroupPool,
      bitmaps,
    });
    const transition = transitions.evaluate(frame, contentNodeIds, previews.size);
    const tileImages = resolveTileImages({
      frame,
      partitioned,
      placeholderIds,
      atomicTransition: transition.atomicTransition,
      maxBakesOverride: isSpaceSwitchFrame ? PAN_MAX_TILE_BAKES_PER_FRAME : undefined,
    });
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
    drawOverviewLayers(
      layer,
      frame.drag,
      forceSceneDraw || isSpaceSwitchFrame || transition.requiresImmediateDraw,
    );
  }

  function handleDragFrame(translation: CanvasDragTranslation | undefined) {
    const layer = toValue(options.layer);
    if (!layer) return;
    if (translation === undefined) {
      const wasDragging = lastDragNodeIds !== undefined || transitions.isWholeSceneMoving();
      lastDragNodeIds = undefined;
      if (wasDragging) update(layer, true);
      return;
    }
    if (translation.nodeIds !== lastDragNodeIds) {
      lastDragNodeIds = translation.nodeIds;
      update(layer, true);
      return;
    }
    const totalSceneNodes = options.scene
      ? toValue(options.scene).nodes.length
      : toValue(options.nodes).length;
    applyOverviewDragLayerOffsets({
      overview: layer,
      drag: options.dragLayer ? toValue(options.dragLayer) : undefined,
      translation,
      totalSceneNodes,
      draw: true,
    });
  }

  if (options.spaceId !== undefined) {
    watch(
      () => toValue(options.spaceId),
      (next, prev) => next !== prev && resetForSpaceSwitch(next),
      {
        flush: "sync",
      },
    );
  }
  watch(
    () => (options.dragChannel ? toValue(options.dragChannel) : undefined),
    (channel) => {
      stopObservingDrag?.();
      stopObservingDrag = undefined;
      lastDragNodeIds = undefined;
      if (!channel) return;
      stopObservingDrag = channel.observe(handleDragFrame);
      const current = channel.get();
      if (current) handleDragFrame(current);
    },
    { flush: "sync", immediate: true },
  );
  watch(createOverviewWatchSources(options), ([layer]) => layer && update(layer), {
    flush: "post",
    immediate: true,
  });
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
    stopObservingDrag?.();
    stopObservingDrag = undefined;
    cancelBakeContinuation();
    tileCache.clear();
    groupPool.dispose();
    dragGroupPool.dispose();
    bitmaps.dispose();
  });
}
