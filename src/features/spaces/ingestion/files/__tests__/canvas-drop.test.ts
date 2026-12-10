import { beforeEach, describe, expect, it, vi } from "vitest";

import { createSpaceNode } from "../../../canvas/core/node";
import { importDroppedFiles } from "../drop";
import type { importSpaceBatch } from "../import-batch";

const mocks = vi.hoisted(() => ({
  current: undefined as unknown,
  importSpaceBatch: vi.fn<typeof importSpaceBatch>(),
  spaceImportContext: vi.fn<() => object>(() => ({})),
  port: { spaceId: "space-a", importJsonCanvas: vi.fn<(path: string) => Promise<string[]>>() },
}));

vi.mock("../../../session/space-store", () => ({ useSpaceStore: () => mocks.current }));
vi.mock("../import-batch", () => ({ importSpaceBatch: mocks.importSpaceBatch }));
vi.mock("../import-context", () => ({ spaceImportContext: mocks.spaceImportContext }));
vi.mock("../../../canvas-exchange/canvas-exchange-session", () => ({
  activeCanvasExchangePort: { value: mocks.port },
}));

function store() {
  return (mocks.current = {
    activeSpaceId: "space-a",
    workbench: { canvas: true },
    requestReveal: vi.fn<(ids: readonly string[]) => void>(),
  });
}

describe("canvas file drop", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.port.spaceId = "space-a";
  });

  it("reveals successful imports and exposes failed imports", async () => {
    const current = store();
    const failure = new Error("Unreadable file");
    const imported = createSpaceNode(
      { kind: "note", title: "Imported", tiptapContent: { type: "doc" }, plainText: "" },
      { x: 80, y: 120 },
      "node-one",
    );
    mocks.importSpaceBatch.mockResolvedValue([
      { status: "imported", key: "/one.pdf", nodes: [imported] },
      { status: "failed", key: "/two.pdf", error: failure },
    ]);

    await expect(
      importDroppedFiles(
        { paths: ["/one.pdf", "/two.pdf"], position: { x: 0, y: 0 } },
        {
          x: 80,
          y: 120,
        },
      ),
    ).rejects.toBe(failure);
    expect(current.requestReveal).toHaveBeenCalledWith(["node-one"]);
  });

  it("treats user cancellation as a normal outcome", async () => {
    const current = store();
    mocks.importSpaceBatch.mockResolvedValue([{ status: "cancelled", key: "/one.pdf" }]);

    await expect(
      importDroppedFiles(
        { paths: ["/one.pdf"], position: { x: 0, y: 0 } },
        {
          x: 80,
          y: 120,
        },
      ),
    ).resolves.toBeUndefined();
    expect(current.requestReveal).not.toHaveBeenCalled();
  });

  it("imports dropped JSON Canvas files through the canvas exchange and reports every failure", async () => {
    store();
    const assetFailure = new Error("Unreadable file");
    const canvasFailure = new Error("Invalid canvas");
    mocks.importSpaceBatch.mockResolvedValue([{ status: "failed", key: "/notes.pdf", error: assetFailure }]);
    mocks.port.importJsonCanvas.mockResolvedValueOnce([]).mockRejectedValueOnce(canvasFailure);

    await expect(
      importDroppedFiles(
        { paths: ["/board.canvas", "/notes.pdf", "/other.CANVAS"], position: { x: 0, y: 0 } },
        { x: 80, y: 120 },
      ),
    ).rejects.toMatchObject({ errors: [assetFailure, canvasFailure] });
    expect(mocks.importSpaceBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        requests: [{ key: "/notes.pdf", path: "/notes.pdf", sourceAccess: "scoped" }],
      }),
    );
    expect(mocks.port.importJsonCanvas.mock.calls).toEqual([["/board.canvas"], ["/other.CANVAS"]]);
  });

  it("does not import dropped canvases into a Space the person switched to", async () => {
    store();
    mocks.importSpaceBatch.mockResolvedValue([]);
    mocks.port.spaceId = "space-b";

    await expect(
      importDroppedFiles({ paths: ["/board.canvas"], position: { x: 0, y: 0 } }, { x: 80, y: 120 }),
    ).rejects.toThrow("JSON Canvas import target changed");
    expect(mocks.port.importJsonCanvas).not.toHaveBeenCalled();
  });
});
