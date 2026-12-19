import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearTauriIpcMocks, mockTauriInvoke } from "../../../../foundation/ipc/testing";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

import { saveCanvasThumbnailBlob } from "../canvas-thumbnail-file";

describe("managed canvas thumbnail file", () => {
  beforeEach(() => {
    mocks.invoke.mockReset().mockResolvedValue("/managed/spaces/assets/canvas-thumbnail-thumbnail-id.jpg");
    mockTauriInvoke(mocks.invoke);
  });
  afterEach(() => clearTauriIpcMocks());

  it("persists JPEG bytes rather than a Data URL", async () => {
    const path = await saveCanvasThumbnailBlob(
      new Blob([new Uint8Array([1, 2, 3])], {
        type: "image/jpeg",
      }),
    );
    expect(path).toBe("/managed/spaces/assets/canvas-thumbnail-thumbnail-id.jpg");
    expect(mocks.invoke).toHaveBeenCalledWith("plugin:spaces|save_canvas_thumbnail", {
      bytes: [1, 2, 3],
    });
  });

  it("rejects an unexpected encoding", async () => {
    await expect(saveCanvasThumbnailBlob(new Blob(["png"], { type: "image/png" }))).rejects.toThrow("JPEG");
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});
