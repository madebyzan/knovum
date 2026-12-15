import { warn as logWarn } from "@tauri-apps/plugin-log";
import Konva from "konva";
import { onScopeDispose, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import {
  canvasOverviewImageSource,
  loadCanvasOverviewImage,
  releaseCanvasOverviewImage,
} from "../overview/assets";
import { canvasOverviewLabelled, createCanvasOverviewNode } from "../overview/nodes";
import {
  OVERVIEW_TILE_NODE_THRESHOLD,
  SpatialOverviewTileCache,
  type TileOverviewNodeEntry,
} from "../overview/spatial-tile-cache";
import type { CanvasSceneNode } from "../scene/canvas-scene";
import { canvasFocusNodeOpacity } from "../scene/focus-dimming";

interface CanvasOverviewLayerOptions {
  layer: MaybeRefOrGetter<Konva.Layer | undefined>;
  /** The visible nodes that do not show their content, in paint order. */
  nodes: MaybeRefOrGetter<readonly CanvasSceneNode[]>;
  layoutPreviewByNodeId: () => ReadonlyMap<string, CanvasNodeLayoutV1>;
  palette: MaybeRefOrGetter<CanvasPalette>;
  zoom: MaybeRefOrGetter<number>;
  focusNodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
  selectedNodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
}

interface OverviewDrawing {
  sceneNode: CanvasSceneNode;
  palette: CanvasPalette;
  labelled: boolean;
  source: string | undefined;
}

interface DrawnOverview extends OverviewDrawing {
  group: Konva.Group;
  image: ImageBitmap | undefined;
}

interface RetainedBitmap {
  source: string;
  bitmap: ImageBitmap | undefined;
}

/**
 * Draws the visible nodes that do not mount their content as their overview, on one Konva layer.
 *
 * Small overview sets render as incrementally reordered per-node Konva groups; large overview sets
 * (`>= OVERVIEW_TILE_NODE_THRESHOLD`) bake static nodes into `SpatialOverviewTileCache` offscreen
 * tiles while live-dragged and focus-lit nodes stay on dynamic groups above the tiles.
 */
export function useCanvasOverviewLayer(options: CanvasOverviewLayerOptions) {
  const drawnByNodeId = new Map<string, DrawnOverview>();
  const bitmapsByNodeId = new Map<string, RetainedBitmap>();
  const tileCache = new SpatialOverviewTileCache();
  let disposed = false;

  function drawGroup(drawn: DrawnOverview) {
    drawn.group.destroyChildren();
    drawn.group.add(
      createCanvasOverviewNode({
        sceneNode: drawn.sceneNode,
        palette: drawn.palette,
        labelled: drawn.labelled,
        ...(drawn.image ? { image: drawn.image } : {}),
      }),
    );
  }

  function ensureBitmap(nodeId: string, source: string | undefined): ImageBitmap | undefined {
    const existing = bitmapsByNodeId.get(nodeId);
    if (!source) {
      if (existing) {
        releaseCanvasOverviewImage(existing.bitmap);
        bitmapsByNodeId.delete(nodeId);
      }
      return undefined;
    }
    if (existing?.source === source) return existing.bitmap;
    if (existing) releaseCanvasOverviewImage(existing.bitmap);
    bitmapsByNodeId.set(nodeId, { source, bitmap: undefined });
    void loadCanvasOverviewImage(source)
      .then((bitmap) => {
        const current = bitmapsByNodeId.get(nodeId);
        if (disposed || current?.source !== source || bitmap.width === 0 || bitmap.height === 0) {
          releaseCanvasOverviewImage(bitmap);
          return undefined;
        }
        releaseCanvasOverviewImage(current.bitmap);
        current.bitmap = bitmap;
        const layer = toValue(options.layer);
        if (layer) update(layer);
        return undefined;
      })
      .catch(
        (error: unknown) => void logWarn(`Canvas overview could not load a preview image: ${String(error)}`),
      );
    return undefined;
  }

  function drawingOf(sceneNode: CanvasSceneNode, previews: ReadonlyMap<string, CanvasNodeLayoutV1>) {
    const layout = previews.get(sceneNode.node.id) ?? sceneNode.layout;
    const drawn = layout === sceneNode.layout ? sceneNode : { ...sceneNode, layout };
    return {
      sceneNode: drawn,
      palette: toValue(options.palette),
      labelled: canvasOverviewLabelled(drawn, toValue(options.zoom)),
      source: canvasOverviewImageSource(sceneNode),
    } satisfies OverviewDrawing;
  }

  function refreshGroup(nodeId: string, drawing: OverviewDrawing, image: ImageBitmap | undefined) {
    const drawn = drawnByNodeId.get(nodeId);
    if (drawn && sameDrawing(drawn, drawing) && drawn.image === image) {
      drawn.sceneNode = drawing.sceneNode;
      return drawn;
    }
    const next: DrawnOverview = drawn
      ? Object.assign(drawn, drawing, { image })
      : { ...drawing, group: new Konva.Group({ listening: false }), image };
    drawnByNodeId.set(nodeId, next);
    drawGroup(next);
    return next;
  }

  function pruneUnusedResources(activeIds: ReadonlySet<string>, activeGroupIds: ReadonlySet<string>) {
    for (const [nodeId, retained] of bitmapsByNodeId) {
      if (activeIds.has(nodeId)) continue;
      releaseCanvasOverviewImage(retained.bitmap);
      bitmapsByNodeId.delete(nodeId);
    }
    for (const [nodeId, drawn] of drawnByNodeId) {
      if (activeGroupIds.has(nodeId)) continue;
      drawn.group.destroy();
      drawnByNodeId.delete(nodeId);
    }
  }

  function update(layer: Konva.Layer) {
    const previews = options.layoutPreviewByNodeId();
    const focusIds = toValue(options.focusNodeIds);
    const selectedIds = toValue(options.selectedNodeIds);
    const palette = toValue(options.palette);
    const zoom = toValue(options.zoom);
    const nodes = toValue(options.nodes);
    const activeIds = new Set(nodes.map(({ node }) => node.id));
    const useTiles = nodes.length >= OVERVIEW_TILE_NODE_THRESHOLD;
    const tileEntries: TileOverviewNodeEntry[] = [];
    const dynamicGroups: Konva.Group[] = [];
    const activeGroupIds = new Set<string>();

    for (const sceneNode of nodes) {
      const nodeId = sceneNode.node.id;
      const drawing = drawingOf(sceneNode, previews);
      const image = ensureBitmap(nodeId, drawing.source);
      const opacity = canvasFocusNodeOpacity(nodeId, focusIds, selectedIds);
      const isDynamic = !useTiles || previews.has(nodeId) || (focusIds.size > 0 && opacity === 1);
      if (!isDynamic) {
        tileEntries.push({ sceneNode: drawing.sceneNode, image, opacity });
        continue;
      }
      const { frame } = drawing.sceneNode.layout;
      const group = refreshGroup(nodeId, drawing, image).group;
      group.setAttrs({ x: frame.x, y: frame.y, rotation: frame.rotation, opacity });
      dynamicGroups.push(group);
      activeGroupIds.add(nodeId);
    }

    pruneUnusedResources(activeIds, activeGroupIds);
    const tileImages = useTiles ? tileCache.sync(tileEntries, palette, zoom) : (tileCache.clear(), []);
    syncLayerChildren(layer, [...tileImages, ...dynamicGroups]);
    layer.batchDraw();
  }

  watch(
    [
      () => toValue(options.layer),
      () => toValue(options.nodes),
      () => {
        const previews = options.layoutPreviewByNodeId();
        return previews.size === 0 ? 0 : [...previews.entries()];
      },
      () => toValue(options.palette),
      () => toValue(options.zoom),
      () => toValue(options.focusNodeIds),
      () => toValue(options.selectedNodeIds),
    ],
    ([layer]) => {
      if (layer) update(layer);
    },
    { flush: "post", immediate: true },
  );
  onScopeDispose(() => {
    disposed = true;
    tileCache.clear();
    for (const drawn of drawnByNodeId.values()) drawn.group.destroy();
    drawnByNodeId.clear();
    for (const retained of bitmapsByNodeId.values()) releaseCanvasOverviewImage(retained.bitmap);
    bitmapsByNodeId.clear();
  });
}

function syncLayerChildren(layer: Konva.Layer, desired: readonly (Konva.Image | Konva.Group)[]) {
  const desiredSet = new Set<Konva.Node>(desired);
  for (const child of layer.getChildren().slice()) {
    if (!desiredSet.has(child)) child.remove();
  }
  for (let index = 0; index < desired.length; index += 1) {
    const node = desired[index]!;
    if (node.getParent() !== layer) layer.add(node);
    if (node.index !== index) node.zIndex(index);
  }
}

function sameDrawing(current: OverviewDrawing, next: OverviewDrawing) {
  const before = current.sceneNode.layout;
  const after = next.sceneNode.layout;
  return (
    current.sceneNode.node === next.sceneNode.node &&
    current.palette === next.palette &&
    current.labelled === next.labelled &&
    current.source === next.source &&
    before.frame.width === after.frame.width &&
    before.frame.height === after.frame.height &&
    before.appearance === after.appearance
  );
}
