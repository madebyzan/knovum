import { beforeEach, describe, expect, it, vi } from "vitest";

import { importSpaceFromPicker } from "../import-flow";

const mocks = vi.hoisted(() => ({
  chooseSpaceSourcePath: vi.fn<() => Promise<string | undefined>>(),
  importSpaceSource: vi.fn<() => Promise<[]>>(async () => []),
  port: {
    spaceId: "space-a",
    importJsonCanvas: vi.fn<(path: string) => Promise<string[]>>(async () => ["node-1"]),
  },
}));

vi.mock("../../../session/space-store", () => ({
  useSpaceStore: () => ({
    activeSpaceId: "space-a",
    nodes: [{ id: "node-1" }, { id: "node-2" }],
    nextInsertionPoint: () => ({ x: 0, y: 0 }),
  }),
}));
vi.mock("../../../assets/asset-operations", () => ({ chooseSpaceSourcePath: mocks.chooseSpaceSourcePath }));
vi.mock("../import-context", () => ({ spaceImportContext: () => ({}) }));
vi.mock("../import-session", () => ({ importSpaceSource: mocks.importSpaceSource }));
vi.mock("../../../canvas-exchange/canvas-exchange-session", () => ({
  activeCanvasExchangePort: { value: mocks.port },
}));

const labels = { title: "Resource", preparing: "Preparing" };

describe("picker import", () => {
  beforeEach(() => vi.clearAllMocks());

  it("imports a picked JSON Canvas file through the canvas exchange when allowed and returns its nodes", async () => {
    mocks.chooseSpaceSourcePath.mockResolvedValue("/board.canvas");

    await expect(importSpaceFromPicker(labels, {}, { allowJsonCanvas: true })).resolves.toEqual([
      { id: "node-1" },
    ]);
    expect(mocks.port.importJsonCanvas).toHaveBeenCalledWith("/board.canvas");
    expect(mocks.importSpaceSource).not.toHaveBeenCalled();
  });

  it("keeps a picked JSON Canvas file as a Space resource otherwise", async () => {
    mocks.chooseSpaceSourcePath.mockResolvedValue("/board.canvas");

    await importSpaceFromPicker(labels);
    expect(mocks.importSpaceSource).toHaveBeenCalledWith(
      expect.objectContaining({ source: "/board.canvas" }),
    );
    expect(mocks.port.importJsonCanvas).not.toHaveBeenCalled();
  });
});
