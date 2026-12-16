import Konva from "konva";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { effectScope, nextTick, shallowRef, type ShallowRef } from "vue";

import { createSpaceNotePayload, createSpaceTextPayload } from "../../../model/tiptap-content";
import { createSpaceNode } from "../../core/node";
import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import { createCanvasDragChannel, type CanvasDragChannel } from "../interaction/drag-translation";
import { createCanvasOverviewNode } from "../overview/nodes";
import { useCanvasOverviewLayer } from "../rendering/use-canvas-overview-layer";
import type { CanvasSceneNode } from "../scene/canvas-scene";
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

/** Konva needs a 2D context; drawing is not under test, so every call is inert. */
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

function notes(...nodeIds: string[]): readonly CanvasSceneNode[] {
  return projectCanvasScene({
    nodes: nodeIds.map((id) => createSpaceNode(createSpaceNotePayload(id, `${id} text`), { x: 0, y: 0 }, id)),
    relations: [],
    document: {
      version: 1,
      viewport: { x: 0, y: 0, zoom: 1 },
      nodes: nodeIds.map((nodeId, index) => ({
        nodeId,
        frame: { x: index * 300, y: 0, width: 200, height: 160, rotation: 0 },
        sizingMode: "frame",
        zIndex: index,
      })),
    },
  }).nodes;
}

interface DrawOverviewOptions {
  zoom?: number;
  focusNodeIds?: ShallowRef<ReadonlySet<string>>;
  selectedNodeIds?: ShallowRef<ReadonlySet<string>>;
  dragChannel?: CanvasDragChannel;
}

function drawOverview(initial: readonly CanvasSceneNode[], options: DrawOverviewOptions = {}) {
  const {
    zoom = 0.2,
    focusNodeIds = shallowRef<ReadonlySet<string>>(new Set()),
    selectedNodeIds = shallowRef<ReadonlySet<string>>(new Set()),
    dragChannel,
  } = options;
  const layer = new Konva.Layer();
  const dragLayer = dragChannel ? new Konva.Layer() : undefined;
  const nodes = shallowRef<readonly CanvasSceneNode[]>(initial);
  const previews = shallowRef<ReadonlyMap<string, CanvasNodeLayoutV1>>(new Map());
  const scale = shallowRef(zoom);
  const scope = effectScope();
  scope.run(() =>
    useCanvasOverviewLayer({
      layer: shallowRef(layer),
      ...(dragLayer ? { dragLayer: shallowRef(dragLayer) } : {}),
      ...(dragChannel ? { dragChannel } : {}),
      nodes,
      layoutPreviewByNodeId: () => previews.value,
      palette: shallowRef(palette),
      zoom: scale,
      focusNodeIds,
      selectedNodeIds,
    }),
  );
  onTestFinished(() => {
    scope.stop();
    layer.destroy();
    dragLayer?.destroy();
  });
  const drawing = (index: number) => (layer.getChildren()[index] as Konva.Group).getChildren()[0];
  return { layer, dragLayer, nodes, previews, scale, focusNodeIds, selectedNodeIds, drawing };
}

it("draws each overview node at its frame in paint order", async () => {
  const { layer } = drawOverview(notes("first", "second"));
  await nextTick();

  expect(layer.getChildren().map((group) => group.position())).toEqual([
    { x: 0, y: 0 },
    { x: 300, y: 0 },
  ]);
});

it("moves a node with its layout preview without redrawing it", async () => {
  const scene = notes("dragged");
  const { layer, previews, drawing } = drawOverview(scene);
  await nextTick();
  const drawn = drawing(0);

  previews.value = new Map([
    ["dragged", { ...scene[0]!.layout, frame: { ...scene[0]!.layout.frame, x: 40, y: 25 } }],
  ]);
  await nextTick();

  expect(layer.getChildren()[0]!.position()).toEqual({ x: 40, y: 25 });
  expect(drawing(0)).toBe(drawn);
});

it("redraws a node only when what its drawing shows changes", async () => {
  const { nodes, scale, drawing } = drawOverview(notes("note"));
  await nextTick();
  const drawn = drawing(0);

  scale.value = 0.25;
  await nextTick();
  expect(drawing(0)).toBe(drawn);

  scale.value = 0.01;
  await nextTick();
  expect(drawing(0)).not.toBe(drawn);

  const relabelled = drawing(0);
  nodes.value = notes("note");
  await nextTick();
  expect(drawing(0)).not.toBe(relabelled);
});

it("drops a node once it mounts its content", async () => {
  const { layer, nodes } = drawOverview(notes("first", "second"));
  await nextTick();

  nodes.value = nodes.value.slice(1);
  await nextTick();

  expect(layer.getChildren()).toHaveLength(1);
  expect(layer.getChildren()[0]!.position()).toEqual({ x: 300, y: 0 });
});

it("draws non-scaling borders and content skeletons for unlabelled cards and text nodes", () => {
  const [note] = notes("card");
  const cardGroup = createCanvasOverviewNode({ sceneNode: note!, palette, labelled: false });
  const cardChildren = cardGroup.getChildren();
  expect(cardChildren.length).toBeGreaterThan(1);
  expect(cardChildren[0]!.attrs.stroke).toBe(palette.border);
  expect(cardChildren[0]!.attrs.strokeScaleEnabled).toBe(false);

  const [textNode] = projectCanvasScene({
    nodes: [createSpaceNode(createSpaceTextPayload("Heading"), { x: 0, y: 0 }, "heading")],
    relations: [],
    document: {
      version: 1,
      viewport: { x: 0, y: 0, zoom: 1 },
      nodes: [
        {
          nodeId: "heading",
          frame: { x: 0, y: 0, width: 240, height: 80, rotation: 0 },
          sizingMode: "frame",
          zIndex: 0,
        },
      ],
    },
  }).nodes;
  const textGroup = createCanvasOverviewNode({ sceneNode: textNode!, palette, labelled: false });
  expect(textGroup.getChildren().length).toBeGreaterThan(0);
});

it("dims unfocused overview groups without rebuilding their drawings", async () => {
  const { layer, focusNodeIds, drawing } = drawOverview(notes("focused", "dimmed"));
  await nextTick();
  const focusedDrawing = drawing(0);
  const dimmedDrawing = drawing(1);

  focusNodeIds.value = new Set(["focused"]);
  await nextTick();

  expect(layer.getChildren()[0]!.opacity()).toBe(1);
  expect(layer.getChildren()[1]!.opacity()).toBeLessThan(0.5);
  expect(drawing(0)).toBe(focusedDrawing);
  expect(drawing(1)).toBe(dimmedDrawing);
});

it("lifts dragged overview nodes atomically onto dragLayer on frame 1 and translates in O(1)", async () => {
  const dragChannel = createCanvasDragChannel();
  const { layer, dragLayer } = drawOverview(notes("first", "second"), { zoom: 0.2, dragChannel });
  await nextTick();
  expect(layer.getChildren()).toHaveLength(2);
  expect(dragLayer!.getChildren()).toHaveLength(0);

  const nodeIds = new Set(["first"]);
  const structureNodeIds = new Set(["s-first"]);
  dragChannel.update({ structureNodeIds, nodeIds, dx: 24, dy: 12 });

  expect(layer.getChildren()).toHaveLength(1);
  expect(dragLayer!.getChildren()).toHaveLength(1);
  expect(dragLayer!.position()).toEqual({ x: 24, y: 12 });

  const liftedGroup = dragLayer!.getChildren()[0];
  dragChannel.update({ structureNodeIds, nodeIds, dx: 90, dy: -30 });
  expect(dragLayer!.getChildren()[0]).toBe(liftedGroup);
  expect(dragLayer!.position()).toEqual({ x: 90, y: -30 });

  dragChannel.clear();
  expect(dragLayer!.position()).toEqual({ x: 0, y: 0 });
  expect(dragLayer!.getChildren()).toHaveLength(0);
  expect(layer.getChildren()).toHaveLength(2);
});
