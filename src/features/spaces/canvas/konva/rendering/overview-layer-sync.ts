import type Konva from "konva";

import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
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
import type { OverviewDrawing, createOverviewGroupPool } from "./overview-group-pool";

type OverviewGroupPool = ReturnType<typeof createOverviewGroupPool>;
type OverviewBitmapRegistry = ReturnType<typeof createOverviewBitmapRegistry>;
type SceneTileIndex = ReturnType<typeof buildSceneTileIndex>;

export const PAN_MAX_TILE_BAKES_PER_FRAME = 2;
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
  placeholderIds?: ReadonlySet<string> | undefined;
  liftedDragIds: ReadonlySet<string> | undefined;
  allowDecode: boolean;
  maxEdge: number;
  groupPool: OverviewGroupPool;
  dragGroupPool: OverviewGroupPool;
  bitmaps: OverviewBitmapRegistry;
}

interface OverviewNodePartition {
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
  placeholderIds?: ReadonlySet<string> | undefined;
  excludedDragIds: ReadonlySet<string> | undefined;
  domRequiredIds: ReadonlySet<string> | undefined;
  focusIds: ReadonlySet<string>;
  selectedIds: ReadonlySet<string>;
  palette: CanvasPalette;
  zoom: number;
  allowDecode: boolean;
  atomicTransition: boolean;
  maxBakesOverride?: number | undefined;
  maxEdge: number;
}

function buildOverviewDrawing(input: {
  sceneNode: CanvasSceneNode;
  previews: ReadonlyMap<string, CanvasNodeLayoutV1>;
  palette: CanvasPalette;
  zoom: number;
  placeholder: boolean;
}): OverviewDrawing {
  const { sceneNode, previews, palette, zoom, placeholder } = input;
  const layout = previews.get(sceneNode.node.id) ?? sceneNode.layout;
  const drawn = layout === sceneNode.layout ? sceneNode : { ...sceneNode, layout };
  return {
    sceneNode: drawn,
    palette,
    labelled: canvasOverviewLabelled(drawn, zoom),
    placeholder,
    source: placeholder ? undefined : canvasOverviewImageSource(sceneNode),
  };
}

function syncOverviewNodeGroup(
  pool: OverviewGroupPool,
  drawing: OverviewDrawing,
  image: ImageBitmap | undefined,
  opacity: number,
): Konva.Group {
  const { frame } = drawing.sceneNode.layout;
  const group = pool.sync(drawing.sceneNode.node.id, drawing, image);
  group.setAttrs({ x: frame.x, y: frame.y, rotation: frame.rotation, opacity });
  return group;
}

function isDynamicOverviewNode(
  input: PartitionOverviewNodesInput,
  nodeId: string,
  opacity: number,
  isLifted: boolean,
): boolean {
  return (
    isLifted || !input.useTiles || input.previews.has(nodeId) || (input.focusIds.size > 0 && opacity === 1)
  );
}

function appendPartitionedGroup(
  partition: OverviewNodePartition,
  nodeId: string,
  group: Konva.Group,
  isLifted: boolean,
) {
  if (isLifted) {
    partition.liftedGroups.push(group);
    partition.liftedGroupIds.add(nodeId);
    return;
  }
  partition.dynamicGroups.push(group);
  partition.activeGroupIds.add(nodeId);
}

export function partitionOverviewNodes(input: PartitionOverviewNodesInput): OverviewNodePartition {
  const partition: OverviewNodePartition = {
    activeIds: new Set<string>(),
    tileNodes: [],
    dynamicGroups: [],
    activeGroupIds: new Set<string>(),
    liftedGroups: [],
    liftedGroupIds: new Set<string>(),
  };
  const decodeOptions = { allowDecode: input.allowDecode, maxEdge: input.maxEdge };

  for (const sceneNode of input.nodes) {
    const nodeId = sceneNode.node.id;
    const opacity = canvasFocusNodeOpacity(nodeId, input.focusIds, input.selectedIds);
    const isLifted = Boolean(input.liftedDragIds?.has(nodeId));
    const placeholder = Boolean(input.placeholderIds?.has(nodeId));
    if (!isDynamicOverviewNode(input, nodeId, opacity, isLifted)) {
      if (!input.hasSceneTileIndex) {
        partition.activeIds.add(nodeId);
        const image = placeholder
          ? undefined
          : input.bitmaps.resolve(nodeId, canvasOverviewImageSource(sceneNode), decodeOptions);
        partition.tileNodes.push({ sceneNode, image, opacity, placeholder });
      }
      continue;
    }
    partition.activeIds.add(nodeId);
    const drawing = buildOverviewDrawing({
      sceneNode,
      previews: input.previews,
      palette: input.palette,
      zoom: input.zoom,
      placeholder,
    });
    const image = placeholder ? undefined : input.bitmaps.resolve(nodeId, drawing.source, decodeOptions);
    const pool = isLifted ? input.dragGroupPool : input.groupPool;
    appendPartitionedGroup(partition, nodeId, syncOverviewNodeGroup(pool, drawing, image, opacity), isLifted);
  }

  return partition;
}

export function reconcileOverviewTiles(input: ReconcileOverviewTilesInput) {
  const maxBakes = input.atomicTransition
    ? Number.POSITIVE_INFINITY
    : (input.maxBakesOverride ??
      (input.allowDecode ? SETTLED_MAX_TILE_BAKES_PER_FRAME : PAN_MAX_TILE_BAKES_PER_FRAME));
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
          placeholderIds: input.placeholderIds,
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
