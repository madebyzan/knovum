import { describe, expect, it, vi } from "vitest";

import { CANVAS_FIT_MAX_ZOOM, CANVAS_MIN_ZOOM } from "../../../core/canvas-zoom";
import { fitCanvasBounds, revealCanvasLayouts } from "../canvas-editor-navigation";

describe("canvas editor navigation", () => {
  it("pans an off-screen node into view without changing zoom", () => {
    const setViewport = vi.fn<(viewport: { x: number; y: number; zoom: number }) => void>();
    revealCanvasLayouts(navigationContext(1.25, setViewport), ["node"], "ensure-visible");

    expect(setViewport).toHaveBeenCalledWith(expect.objectContaining({ zoom: 1.25 }));
  });

  it("centers the target node on focus while preserving the user's current zoom", () => {
    const setViewport = vi.fn<(viewport: { x: number; y: number; zoom: number }) => void>();
    revealCanvasLayouts(navigationContext(0.75, setViewport), ["node"], "focus");

    expect(setViewport).toHaveBeenCalledWith({
      x: (800 - 300 * 0.75) / 2 - 900 * 0.75,
      y: (600 - 220 * 0.75) / 2 - 700 * 0.75,
      zoom: 0.75,
    });
  });

  it("only adjusts zoom for explicit fit-to-bounds requests", () => {
    const setViewport = vi.fn<(viewport: { x: number; y: number; zoom: number }) => void>();
    fitCanvasBounds(navigationContext(0.75, setViewport), { x: 900, y: 700, width: 300, height: 220 });

    expect(setViewport).toHaveBeenCalledWith(expect.objectContaining({ zoom: CANVAS_FIT_MAX_ZOOM }));
  });

  it("clamps fit-to-bounds zoom to CANVAS_MIN_ZOOM for extreme-span canvases", () => {
    const setViewport = vi.fn<(viewport: { x: number; y: number; zoom: number }) => void>();
    fitCanvasBounds(navigationContext(0.72, setViewport), { x: 0, y: 0, width: 350_000, height: 400 });

    expect(setViewport).toHaveBeenCalledWith(expect.objectContaining({ zoom: CANVAS_MIN_ZOOM }));
  });
});

function navigationContext(
  zoom: number,
  setViewport: (viewport: { x: number; y: number; zoom: number }) => void,
) {
  return {
    layouts: () => [layout("node", 900, 700)],
    selectedNodeIds: () => new Set<string>(),
    setSelection: vi.fn<(ids: readonly string[]) => void>(),
    setViewport,
    size: () => ({ width: 800, height: 600 }),
    viewport: () => ({ x: 0, y: 0, zoom }),
  };
}

function layout(nodeId: string, x: number, y: number) {
  return {
    nodeId,
    frame: { x, y, width: 300, height: 220, rotation: 0 },
    sizingMode: "frame" as const,
    zIndex: 0,
  };
}
