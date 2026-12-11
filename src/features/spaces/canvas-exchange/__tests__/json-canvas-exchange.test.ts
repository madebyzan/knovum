import { describe, expect, it, vi } from "vitest";

import type { SpaceEditSnapshot } from "../../model/structure/schema/edit-snapshot";
import { createJsonCanvasExchangePort } from "../json-canvas-exchange";
import type { CanvasImportReceipt } from "../json-canvas-import-contract";

function receipt(...nodeIds: string[]): CanvasImportReceipt {
  return {
    importedNodes: nodeIds.map((nodeId) => ({ sourceId: nodeId, nodeId })),
    importedRelations: [],
    snapshot: {} as SpaceEditSnapshot,
    revision: 1,
  };
}

function port(
  commitImport: (request: { sourcePath: string }) => Promise<CanvasImportReceipt>,
  currentSpaceId = () => "space-a",
) {
  return createJsonCanvasExchangePort({
    spaceId: "space-a",
    currentSpaceId,
    snapshot: vi.fn<() => SpaceEditSnapshot>(),
    nodes: () => [],
    relations: () => [],
    commitImport,
    transaction: (action) => action(),
  });
}

describe("JSON Canvas exchange port", () => {
  it("runs imports one at a time and keeps going after a failure", async () => {
    const order: string[] = [];
    let releaseFirst!: () => void;
    const firstReleased = new Promise<void>((resolve) => (releaseFirst = resolve));
    const exchange = port(async ({ sourcePath }) => {
      order.push(`start ${sourcePath}`);
      if (sourcePath === "/a.canvas") await firstReleased;
      if (sourcePath === "/b.canvas") throw new Error("Invalid canvas");
      order.push(`end ${sourcePath}`);
      return receipt(`node ${sourcePath}`);
    });

    const imports = Promise.allSettled(
      ["/a.canvas", "/b.canvas", "/c.canvas"].map((path) => exchange.importJsonCanvas(path)),
    );
    await Promise.resolve();
    expect(order).toEqual(["start /a.canvas"]);
    releaseFirst();

    const outcomes = await imports;
    expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect(order).toEqual([
      "start /a.canvas",
      "end /a.canvas",
      "start /b.canvas",
      "start /c.canvas",
      "end /c.canvas",
    ]);
  });

  it("returns the ids of the nodes an import added", async () => {
    const exchange = port(async () => receipt("node-1", "node-2"));

    await expect(exchange.importJsonCanvas("/board.canvas")).resolves.toEqual(["node-1", "node-2"]);
  });

  it("refuses a queued import once its Space is no longer active", async () => {
    let active = "space-a";
    const commitImport = vi.fn<(request: { sourcePath: string }) => Promise<CanvasImportReceipt>>(
      async () => {
        active = "space-b";
        return receipt("node-1");
      },
    );
    const exchange = port(commitImport, () => active);

    const outcomes = await Promise.allSettled([
      exchange.importJsonCanvas("/a.canvas"),
      exchange.importJsonCanvas("/b.canvas"),
    ]);
    expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "rejected"]);
    expect(commitImport).toHaveBeenCalledTimes(1);
  });
});
