import Konva from "konva";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { effectScope, nextTick, shallowRef } from "vue";

import { createSpaceNotePayload } from "../../../model/tiptap-content";
import { createSpaceNode } from "../../core/node";
import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import {
  OVERVIEW_TILE_NODE_THRESHOLD,
  OVERVIEW_TILE_WORLD_SIZE,
  quantizeOverviewTileZoom,
} from "../overview/spatial-tile-buckets";
import { SpatialOverviewTileCache } from "../overview/spatial-tile-cache";
import { useCanvasOverviewLayer } from "../rendering/use-canvas-overview-layer";
import { projectCanvasScene } from "../scene/scene-projection";

const color = "#888888";
const palette: CanvasPalette = {
  typography: { fontFamily: "sans-serif", labelSize: 12, captionSize: 11 },
  accent: color,
  border: color,
  borderStrong: color,
  canvas: color,
  foreground: color,
  foregroundSecondary: color,
  grid: color,
  gridLine: color,
  measurement: color,
  contentFillByPreset: { yellow: color, green: color, blue: color, pink: color, gray: color },
  panel: color,
  relationByColor: { neutral: color, blue: color, green: color, amber: color, red: color, purple: color },
};

const inertContext = {
  canvas: {},
  measureText: () => ({ width: 0 }),
  getImageData: () => ({ data: new Uint8ClampedArray(4) }),
};

beforeEach(() => {
  const context = new Proxy({} as CanvasRenderingContext2D, {
    get: (_target, property) => inertContext[property as keyof typeof inertContext] ?? (() => undefined),
    set: () => true,
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
});

function buildDenseNodes(count: number) {
  return projectCanvasScene({
    nodes: Array.from({ length: count }, (_, index) =>
      createSpaceNode(createSpaceNotePayload(`n-${index}`, `body ${index}`), { x: 0, y: 0 }, `n-${index}`),
    ),
    relations: [],
    document: {
      version: 1,
      viewport: { x: 0, y: 0, zoom: 0.2 },
      nodes: Array.from({ length: count }, (_, index) => ({
        nodeId: `n-${index}`,
        frame: {
          x: (index % 8) * 260,
          y: Math.floor(index / 8) * 220,
          width: 200,
          height: 160,
          rotation: 0,
        },
        sizingMode: "frame",
        zIndex: index,
      })),
    },
  }).nodes;
}

describe("spatial overview tile cache", () => {
  it("quantizes zoom into discrete buckets and reuses baked tiles when unchanged", () => {
    expect(quantizeOverviewTileZoom(0.05)).toBe(0.0625);
    expect(quantizeOverviewTileZoom(0.24)).toBe(0.25);
    expect(quantizeOverviewTileZoom(0.9)).toBe(1);

    const cache = new SpatialOverviewTileCache();
    const nodes = buildDenseNodes(10);
    const tileNodes = nodes.map((sceneNode) => ({ sceneNode, image: undefined, opacity: 1 }));

    const firstPass = cache.sync(tileNodes, palette, 0.2);
    expect(firstPass.images.length).toBeGreaterThan(0);
    expect(firstPass.pendingBakes).toBe(false);
    expect(firstPass.images[0]!.width()).toBe(OVERVIEW_TILE_WORLD_SIZE);

    const secondPass = cache.sync(tileNodes, palette, 0.22);
    expect(secondPass.images).toEqual(firstPass.images);
    expect(secondPass.pendingBakes).toBe(false);

    const nextPalette = { ...palette };
    const budgetedPass = cache.sync(tileNodes, nextPalette, 0.22, 1);
    expect(budgetedPass.images).toHaveLength(firstPass.images.length);
    expect(budgetedPass.images).toEqual(firstPass.images);
    expect(budgetedPass.pendingBakes).toBe(firstPass.images.length > 1);

    const finishedPass = cache.sync(tileNodes, nextPalette, 0.22);
    expect(finishedPass.images.length).toBe(firstPass.images.length);
    expect(finishedPass.pendingBakes).toBe(false);

    cache.clear();
    expect(cache.size).toBe(0);
  });

  it("isolates tiles per Space scope and reuses warm tiles with 0 bakes on return", () => {
    const cache = new SpatialOverviewTileCache();
    const spaceANodes = buildDenseNodes(10).map((sceneNode) => ({ sceneNode, image: undefined, opacity: 1 }));
    const spaceBNodes = buildDenseNodes(4).map((sceneNode) => ({ sceneNode, image: undefined, opacity: 1 }));

    cache.setScope("space-a");
    const passA = cache.sync(spaceANodes, palette, 0.2);
    expect(passA.images.length).toBeGreaterThan(0);

    cache.setScope("space-b");
    const passB = cache.sync(spaceBNodes, palette, 0.2);
    expect(passB.images).not.toEqual(passA.images);

    cache.setScope("space-a");
    const returnA = cache.sync(spaceANodes, palette, 0.2, 0);
    expect(returnA.images).toEqual(passA.images);
    expect(returnA.pendingBakes).toBe(false);

    cache.clear();
  });

  it("switches large overview sets to spatial tiles while keeping dragged nodes dynamic", async () => {
    const layer = new Konva.Layer();
    const nodes = shallowRef(buildDenseNodes(OVERVIEW_TILE_NODE_THRESHOLD + 8));
    const previews = shallowRef<ReadonlyMap<string, CanvasNodeLayoutV1>>(new Map());
    const scope = effectScope();
    scope.run(() =>
      useCanvasOverviewLayer({
        layer: shallowRef(layer),
        nodes,
        layoutPreviewByNodeId: () => previews.value,
        palette: shallowRef(palette),
        zoom: shallowRef(0.2),
        focusNodeIds: shallowRef(new Set<string>()),
        selectedNodeIds: shallowRef(new Set<string>()),
      }),
    );
    onTestFinished(() => {
      scope.stop();
      layer.destroy();
    });
    await nextTick();

    const tiledChildren = layer.getChildren();
    expect(tiledChildren.length).toBeLessThan(20);
    expect(tiledChildren.every((child) => child instanceof Konva.Image)).toBe(true);

    const dragged = nodes.value[0]!;
    previews.value = new Map([
      [dragged.node.id, { ...dragged.layout, frame: { ...dragged.layout.frame, x: 50, y: 60 } }],
    ]);
    await nextTick();

    const withDragged = layer.getChildren();
    const dynamicGroups = withDragged.filter((child) => child instanceof Konva.Group);
    expect(dynamicGroups).toHaveLength(1);
    expect(dynamicGroups[0]!.position()).toEqual({ x: 50, y: 60 });
  });
});
