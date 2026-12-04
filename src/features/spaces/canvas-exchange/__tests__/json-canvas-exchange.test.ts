import { describe, expect, it, vi } from "vitest";

import type { SpaceEditSnapshot } from "../../model/structure/schema/edit-snapshot";
import { createJsonCanvasExchangePort } from "../json-canvas-exchange";
import type { CanvasImportReceipt } from "../json-canvas-import-contract";

function port(commitImport: (request: { sourcePath: string }) => Promise<CanvasImportReceipt>) {
  return createJsonCanvasExchangePort({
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
      return {} as CanvasImportReceipt;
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
});
