import { describe, expect, it } from "vitest";

import type { CanvasDocumentV1 } from "../canvas/core/schema/document";
import { canvasOverviewViewport } from "../canvas/konva/overview/geometry";
import { projectCanvasScene } from "../canvas/konva/scene/scene-projection";
import { createSpaceNotePayload } from "../model/tiptap-content";

function sceneWithFrames(
  frames: readonly { id: string; x: number; y: number; width: number; height: number; rotation?: number }[],
) {
  const document: CanvasDocumentV1 = {
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: frames.map(({ id, x, y, width, height, rotation = 0 }, zIndex) => ({
      nodeId: id,
      frame: { x, y, width, height, rotation },
      sizingMode: "frame",
      zIndex,
    })),
  };
  return projectCanvasScene({
    document,
    nodes: frames.map(({ id, x, y }) => ({
      id,
      type: "note",
      data: createSpaceNotePayload(id, ""),
      initialPosition: { x, y },
    })),
    relations: [],
  });
}

function sceneAt(frame: { x: number; y: number; width: number; height: number; rotation?: number }) {
  return sceneWithFrames([{ id: "note", ...frame }]);
}

describe("canvas overview geometry", () => {
  it("fits the whole document independently of editor viewport", () => {
    const scene = sceneAt({ x: -500, y: 700, width: 1000, height: 500 });
    expect(canvasOverviewViewport(scene, 480, 270)).toEqual({ x: 240, y: -283, scale: 0.44 });
  });

  it("includes rotated node corners", () => {
    const viewport = canvasOverviewViewport(
      sceneAt({ x: 0, y: 0, width: 100, height: 200, rotation: 90 }),
      480,
      270,
    );
    expect(viewport.scale).toBe(1);
    expect(viewport.x).toBe(340);
    expect(viewport.y).toBe(85);
  });

  it("does not depend on a mounted viewport when empty", () => {
    const scene = projectCanvasScene({
      document: { version: 1, viewport: { x: 900, y: 900, zoom: 0.25 }, nodes: [] },
      nodes: [],
      relations: [],
    });
    expect(canvasOverviewViewport(scene, 480, 270)).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it("frames the densest readable cluster instead of shrinking 120-node canvases into specks", () => {
    const grid = Array.from({ length: 120 }, (_, index) => {
      const col = index % 12;
      const row = Math.floor(index / 12);
      return { id: `card-${index}`, x: col * 320, y: row * 320, width: 240, height: 240 };
    });
    const viewport = canvasOverviewViewport(sceneWithFrames(grid), 480, 270);

    expect(240 * viewport.scale).toBeGreaterThanOrEqual(38);
  });

  it("ignores a distant stray outlier so the main cluster fills the cover", () => {
    const cluster = Array.from({ length: 12 }, (_, index) => ({
      id: `main-${index}`,
      x: (index % 4) * 280,
      y: Math.floor(index / 4) * 240,
      width: 240,
      height: 200,
    }));
    const withOutlier = [...cluster, { id: "stray", x: 9000, y: 7000, width: 240, height: 200 }];
    const viewport = canvasOverviewViewport(sceneWithFrames(withOutlier), 480, 270);
    const visibleMain = cluster.filter((card) => {
      const cx = (card.x + card.width / 2) * viewport.scale + viewport.x;
      const cy = (card.y + card.height / 2) * viewport.scale + viewport.y;
      return cx >= 0 && cx <= 480 && cy >= 0 && cy <= 270;
    });

    expect(viewport.scale).toBeGreaterThanOrEqual(0.15);
    expect(visibleMain.length).toBeGreaterThanOrEqual(10);
  });
});
