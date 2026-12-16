import type Konva from "konva";

import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasDragTranslation } from "../interaction/drag-translation";
import { canvasOverviewImageSource } from "../overview/assets";
import { canvasOverviewLabelled } from "../overview/nodes";
import {
  buildVisibleSceneTileBuckets,
  type OverviewTileNode,
  type buildSceneTileIndex,
} from "../overview/spatial-tile-buckets";
import type { SpatialOverviewTileCache } from "../overview/spatial-tile-cache";
import type { CanvasSceneNode } from "../scene/canvas-scene";
import { canvasFocusNodeOpacity } from "../scene/focus-dimming";
import type { createOverviewBitmapRegistry } from "./overview-bitmap-registry";
import {
  syncOverviewLayerChildren,
  type OverviewDrawing,
  type createOverviewGroupPool,
} from "./overview-group-pool";

type OverviewGroupPool = ReturnType<typeof createOverviewGroupPool>;
type OverviewBitmapRegistry = ReturnType<typeof createOverviewBitmapRegistry>;
type SceneTileIndex = ReturnType<typeof buildSceneTileIndex>;

const PAN_MAX_TILE_BAKES_PER_FRAME = 2;
const SETTLED_MAX_TILE_BAKES_PER_FRAME = 6;

interface PartitionOverviewNodesInput {
  nodes: readonly CanvasSceneNode[];
  previews: ReadonlyMap<string, CanvasNodeLayoutV1>;
  focusIds: ReadonlySet<string>;
  selectedIds: ReadonlySet<string>;
  palette: CanvasPalette;
  zoom: number;
  useTiles: boolean;
  hasSceneTileIndex: boolean;
  liftedDragIds: ReadonlySet<string> | undefined;
  allowDecode: boolean;
  maxEdge: number;
  groupPool: OverviewGroupPool;
  dragGroupPool: OverviewGroupPool;
  bitmaps: OverviewBitmapRegistry;
}

interface PartitionOverviewNodesResult {
  activeIds: Set<string>;
  tileNodes: OverviewTileNode[];
  dynamicGroups: Konva.Group[];
  activeGroupIds: Set<string>;
  liftedGroups: Konva.Group[];
  liftedGroupIds: Set<string>;
}

interface ReconcileOverviewTilesInput {
  tileCache: SpatialOverviewTileCache;
  sceneTileIndex: SceneTileIndex | undefined;
  bitmaps: OverviewBitmapRegistry;
  nodes: readonly CanvasSceneNode[];
  tileNodes: readonly OverviewTileNode[];
  activeIds: Set<string>;
  activeGroupIds: ReadonlySet<string>;
  contentNodeIds: ReadonlySet<string> | undefined;
  excludedDragIds: ReadonlySet<string> | undefined;
  domRequiredIds: ReadonlySet<string> | undefined;
  focusIds: ReadonlySet<string>;
  selectedIds: ReadonlySet<string>;
  palette: CanvasPalette;
  zoom: number;
  allowDecode: boolean;
  atomicTransition: boolean;
  maxEdge: number;
}

function buildOverviewDrawing(
  sceneNode: CanvasSceneNode,
  previews: ReadonlyMap<string, CanvasNodeLayoutV1>,
  palette: CanvasPalette,
  zoom: number,
): OverviewDrawing {
  const layout = previews.get(sceneNode.node.id) ?? sceneNode.layout;
  const drawn = layout === sceneNode.layout ? sceneNode : { ...sceneNode, layout };
  return {
    sceneNode: drawn,
    palette,
    labelled: canvasOverviewLabelled(drawn, zoom),
    placeholder: false,
    source: canvasOverviewImageSource(sceneNode),
  };
}

function syncOverviewNodeGroup(
  pool: OverviewGroupPool,
  drawing: OverviewDrawing,
  image: HTMLImageElement | undefined,
  opacity: number,
): Konva.Group {
  const { frame } = drawing.sceneNode.layout;
  const group = pool.sync(drawing.sceneNode.node.id, drawing, image);
  group.setAttrs({ x: frame.x, y: frame.y, rotation: frame.rotation, opacity });
  return group;
}

export function partitionOverviewNodes(input: PartitionOverviewNodesInput): PartitionOverviewNodesResult {
  const activeIds = new Set<string>();
  const tileNodes: OverviewTileNode[] = [];
  const dynamicGroups: Konva.Group[] = [];
  const activeGroupIds = new Set<string>();
  const liftedGroups: Konva.Group[] = [];
  const liftedGroupIds = new Set<string>();
  const decodeOptions = { allowDecode: input.allowDecode, maxEdge: input.maxEdge };

  for (const sceneNode of input.nodes) {
    const nodeId = sceneNode.node.id;
    const opacity = canvasFocusNodeOpacity(nodeId, input.focusIds, input.selectedIds);
    const isLifted = Boolean(input.liftedDragIds?.has(nodeId));
    const isDynamic =
      isLifted || !input.useTiles || input.previews.has(nodeId) || (input.focusIds.size > 0 && opacity === 1);
    if (!isDynamic) {
      if (!input.hasSceneTileIndex) {
        activeIds.add(nodeId);
        const image = input.bitmaps.resolve(nodeId, canvasOverviewImageSource(sceneNode), decodeOptions);
        tileNodes.push({ sceneNode, image, opacity, placeholder: false });
      }
      continue;
    }
    activeIds.add(nodeId);
    const drawing = buildOverviewDrawing(sceneNode, input.previews, input.palette, input.zoom);
    const image = input.bitmaps.resolve(nodeId, drawing.source, decodeOptions);
    const group = syncOverviewNodeGroup(
      isLifted ? input.dragGroupPool : input.groupPool,
      drawing,
      image,
      opacity,
    );
    if (isLifted) {
      liftedGroups.push(group);
      liftedGroupIds.add(nodeId);
    } else {
      dynamicGroups.push(group);
      activeGroupIds.add(nodeId);
    }
  }

  return { activeIds, tileNodes, dynamicGroups, activeGroupIds, liftedGroups, liftedGroupIds };
}

export function reconcileOverviewTiles(input: ReconcileOverviewTilesInput) {
  const maxBakes = input.atomicTransition
    ? Number.POSITIVE_INFINITY
    : input.allowDecode
      ? SETTLED_MAX_TILE_BAKES_PER_FRAME
      : PAN_MAX_TILE_BAKES_PER_FRAME;
  const excludedIds = new Set([...(input.contentNodeIds ?? []), ...input.activeGroupIds]);
  if (input.excludedDragIds) {
    for (const id of input.excludedDragIds) excludedIds.add(id);
  }
  return input.sceneTileIndex
    ? input.tileCache.syncTileBuckets(
        buildVisibleSceneTileBuckets({
          visibleNodes: input.nodes,
          tileIndex: input.sceneTileIndex,
          excludedIds,
          placeholder: false,
          domRequiredIds: input.domRequiredIds,
          focusIds: input.focusIds,
          selectedIds: input.selectedIds,
          activeIds: input.activeIds,
          resolveImage: (nodeId, source) =>
            input.bitmaps.resolve(nodeId, source, {
              allowDecode: input.allowDecode,
              maxEdge: input.maxEdge,
            }),
        }),
        input.palette,
        input.zoom,
        maxBakes,
      )
    : input.tileCache.sync(input.tileNodes, input.palette, input.zoom, maxBakes);
}

export function resetOverviewLayer(layer: Konva.Layer | undefined) {
  if (!layer) return;
  layer.position({ x: 0, y: 0 });
  syncOverviewLayerChildren(layer, []);
  layer.drawScene();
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
