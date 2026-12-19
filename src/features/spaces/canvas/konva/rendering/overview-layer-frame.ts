import type Konva from "konva";
import { toValue, type MaybeRefOrGetter } from "vue";

import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasDragChannel, CanvasDragTranslation } from "../interaction/drag-translation";
import { CONTENT_IMAGE_MAX_EDGE_PX, OVERVIEW_IMAGE_MAX_EDGE_PX } from "../overview/assets";
import { OVERVIEW_TILE_NODE_THRESHOLD, quantizeOverviewTileZoom } from "../overview/spatial-tile-buckets";
import type { CanvasScene, CanvasSceneNode } from "../scene/canvas-scene";
import { showsNodeContent } from "../scene/content-legibility";
import { syncOverviewLayerChildren } from "./overview-group-pool";

export interface OverviewFrameOptions {
  dragLayer?: MaybeRefOrGetter<Konva.Layer | undefined>;
  dragChannel?: MaybeRefOrGetter<CanvasDragChannel | undefined>;
  nodes: MaybeRefOrGetter<readonly CanvasSceneNode[]>;
  scene?: MaybeRefOrGetter<CanvasScene>;
  panning?: MaybeRefOrGetter<boolean>;
  palette: MaybeRefOrGetter<CanvasPalette>;
  zoom: MaybeRefOrGetter<number>;
  focusNodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
  selectedNodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
}

export interface OverviewLayerWatchOptions extends OverviewFrameOptions {
  layer: MaybeRefOrGetter<Konva.Layer | undefined>;
  contentNodeIds?: MaybeRefOrGetter<ReadonlySet<string>>;
  targetContentNodeIds?: MaybeRefOrGetter<ReadonlySet<string> | undefined>;
  layoutPreviewByNodeId: () => ReadonlyMap<string, CanvasNodeLayoutV1>;
}

export interface OverviewFrameContext {
  nodes: readonly CanvasSceneNode[];
  zoom: number;
  totalSceneNodes: number;
  drag: Konva.Layer | undefined;
  translation: CanvasDragTranslation | undefined;
  wholeSceneMoving: boolean;
  liftedDragIds: ReadonlySet<string> | undefined;
  focusIds: ReadonlySet<string>;
  selectedIds: ReadonlySet<string>;
  palette: CanvasPalette;
  allowDecode: boolean;
  useTiles: boolean;
  maxEdge: number;
}

export function createOverviewTransitionTracker() {
  let lastLiftedDragIds: ReadonlySet<string> | undefined;
  let lastWholeSceneMoving = false;
  let lastContentNodeIds: ReadonlySet<string> | undefined;
  let lastPreviewCount = 0;

  return {
    isWholeSceneMoving: () => lastWholeSceneMoving,
    reset() {
      lastLiftedDragIds = undefined;
      lastWholeSceneMoving = false;
      lastContentNodeIds = undefined;
      lastPreviewCount = 0;
    },
    evaluate(
      frame: OverviewFrameContext,
      contentNodeIds: ReadonlySet<string> | undefined,
      previewCount: number,
    ) {
      const dragTransition =
        frame.liftedDragIds !== lastLiftedDragIds || frame.wholeSceneMoving !== lastWholeSceneMoving;
      const contentTransition = lastContentNodeIds !== undefined && contentNodeIds !== lastContentNodeIds;
      const previewTransition = previewCount > 0 !== lastPreviewCount > 0;
      lastLiftedDragIds = frame.liftedDragIds;
      lastWholeSceneMoving = frame.wholeSceneMoving;
      lastContentNodeIds = contentNodeIds;
      lastPreviewCount = previewCount;
      return {
        atomicTransition: dragTransition || previewTransition,
        requiresImmediateDraw:
          dragTransition ||
          contentTransition ||
          previewTransition ||
          previewCount > 0 ||
          frame.translation !== undefined,
      };
    },
  };
}

export function createOverviewWatchSources(options: OverviewLayerWatchOptions) {
  return [
    () => toValue(options.layer),
    () => (options.dragLayer ? toValue(options.dragLayer) : undefined),
    () => toValue(options.nodes),
    () => (options.scene ? toValue(options.scene) : undefined),
    () => (options.contentNodeIds ? toValue(options.contentNodeIds) : undefined),
    () => (options.targetContentNodeIds ? toValue(options.targetContentNodeIds) : undefined),
    () => Boolean(toValue(options.panning)),
    () => {
      const previews = options.layoutPreviewByNodeId();
      return previews.size === 0 ? 0 : [...previews.entries()];
    },
    () => toValue(options.palette),
    () => quantizeOverviewTileZoom(toValue(options.zoom)),
    () => showsNodeContent(toValue(options.zoom)),
    () => toValue(options.focusNodeIds),
    () => (toValue(options.focusNodeIds).size > 0 ? toValue(options.selectedNodeIds) : undefined),
  ] as const;
}

function resolveDragMoveState(
  drag: Konva.Layer | undefined,
  translation: CanvasDragTranslation | undefined,
  totalSceneNodes: number,
) {
  const wholeSceneMoving =
    translation !== undefined && totalSceneNodes > 0 && translation.nodeIds.size >= totalSceneNodes;
  const liftedDragIds =
    drag && translation && !wholeSceneMoving && translation.nodeIds.size > 0
      ? translation.nodeIds
      : undefined;
  return { wholeSceneMoving, liftedDragIds };
}

export function resolveOverviewFrameContext(options: OverviewFrameOptions): OverviewFrameContext {
  const nodes = toValue(options.nodes);
  const zoom = toValue(options.zoom);
  const totalSceneNodes = options.scene ? toValue(options.scene).nodes.length : nodes.length;
  const drag = options.dragLayer ? toValue(options.dragLayer) : undefined;
  const translation = options.dragChannel ? toValue(options.dragChannel)?.get() : undefined;
  const { wholeSceneMoving, liftedDragIds } = resolveDragMoveState(drag, translation, totalSceneNodes);
  return {
    nodes,
    zoom,
    totalSceneNodes,
    drag,
    translation,
    wholeSceneMoving,
    liftedDragIds,
    focusIds: toValue(options.focusNodeIds),
    selectedIds: toValue(options.selectedNodeIds),
    palette: toValue(options.palette),
    allowDecode: !toValue(options.panning),
    useTiles: totalSceneNodes >= OVERVIEW_TILE_NODE_THRESHOLD,
    maxEdge: showsNodeContent(zoom) ? CONTENT_IMAGE_MAX_EDGE_PX : OVERVIEW_IMAGE_MAX_EDGE_PX,
  };
}

export function resetOverviewLayer(layer: Konva.Layer | undefined) {
  if (!layer) return;
  layer.position({ x: 0, y: 0 });
  syncOverviewLayerChildren(layer, []);
  layer.clear();
  layer.drawScene();
}

export function drawOverviewLayers(
  layer: Konva.Layer,
  drag: Konva.Layer | undefined,
  mode: "immediate" | "batched",
) {
  if (mode === "immediate") {
    layer.drawScene();
    drag?.drawScene();
    return;
  }
  layer.batchDraw();
  drag?.batchDraw();
}

function setLayerOffset(layer: Konva.Layer | undefined, x: number, y: number, draw: boolean) {
  if (!layer || (layer.x() === x && layer.y() === y)) return;
  layer.position({ x, y });
  if (draw) layer.drawScene();
}

export function applyOverviewDragLayerOffsets(params: {
  overview: Konva.Layer | undefined;
  drag: Konva.Layer | undefined;
  translation: CanvasDragTranslation | undefined;
  totalSceneNodes: number;
  draw: boolean;
}) {
  const { overview, drag, translation, totalSceneNodes, draw } = params;
  const wholeSceneMoving =
    translation !== undefined && totalSceneNodes > 0 && translation.nodeIds.size >= totalSceneNodes;
  setLayerOffset(
    overview,
    wholeSceneMoving ? translation.dx : 0,
    wholeSceneMoving ? translation.dy : 0,
    draw,
  );
  setLayerOffset(
    drag,
    translation && !wholeSceneMoving ? translation.dx : 0,
    translation && !wholeSceneMoving ? translation.dy : 0,
    draw,
  );
}
