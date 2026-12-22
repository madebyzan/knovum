import { afterEach, describe, expect, it, vi } from "vitest";

import { createOverviewBitmapRegistry } from "../overview-bitmap-registry";

const mocks = vi.hoisted(() => ({
  loadCanvasOverviewImage: vi.fn<(source: string, maxEdge?: number) => Promise<ImageBitmap>>(),
  peekCanvasOverviewImage: vi.fn<(source: string, maxEdge?: number) => ImageBitmap | undefined>(),
  releaseCanvasOverviewImage: vi.fn<(bitmap: ImageBitmap | undefined) => void>(),
}));

vi.mock("../../overview/assets", () => ({
  OVERVIEW_IMAGE_MAX_EDGE_PX: 384,
  loadCanvasOverviewImage: mocks.loadCanvasOverviewImage,
  peekCanvasOverviewImage: mocks.peekCanvasOverviewImage,
  releaseCanvasOverviewImage: mocks.releaseCanvasOverviewImage,
}));

function fakeBitmap(width = 640, height = 360): ImageBitmap {
  return { width, height, close: vi.fn<() => void>() } as unknown as ImageBitmap;
}

describe("createOverviewBitmapRegistry", () => {
  afterEach(() => {
    vi.useRealTimers();
    mocks.loadCanvasOverviewImage.mockReset();
    mocks.peekCanvasOverviewImage.mockReset();
    mocks.releaseCanvasOverviewImage.mockReset();
  });

  it("refreshes the overview layer when a single newly added image finishes decoding", async () => {
    vi.useFakeTimers();
    const bitmap = fakeBitmap();
    let resolveDecode!: (value: ImageBitmap) => void;
    mocks.peekCanvasOverviewImage.mockReturnValue(undefined);
    mocks.loadCanvasOverviewImage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDecode = resolve;
        }),
    );

    const onCoalescedArrival = vi.fn<() => void>();
    const registry = createOverviewBitmapRegistry({
      isPanning: () => false,
      onCoalescedArrival,
    });

    expect(
      registry.resolve("frame-1", "asset://localhost/frame.png?v=1", { allowDecode: true }),
    ).toBeUndefined();
    expect(onCoalescedArrival).not.toHaveBeenCalled();

    resolveDecode(bitmap);
    await Promise.resolve();
    await Promise.resolve();
    vi.advanceTimersByTime(100);

    expect(onCoalescedArrival).toHaveBeenCalledTimes(1);
    expect(registry.resolve("frame-1", "asset://localhost/frame.png?v=1", { allowDecode: true })).toBe(
      bitmap,
    );
    registry.dispose();
  });

  it("coalesces a burst of concurrent decode completions into bounded refreshes", async () => {
    vi.useFakeTimers();
    mocks.peekCanvasOverviewImage.mockReturnValue(undefined);
    mocks.loadCanvasOverviewImage.mockImplementation(() => Promise.resolve(fakeBitmap()));

    const onCoalescedArrival = vi.fn<() => void>();
    const registry = createOverviewBitmapRegistry({
      isPanning: () => false,
      onCoalescedArrival,
    });

    for (let index = 0; index < 8; index += 1) {
      registry.resolve(`node-${index}`, `asset://localhost/${index}.png?v=1`, { allowDecode: true });
    }
    await Promise.resolve();
    await Promise.resolve();
    expect(onCoalescedArrival).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(100);
    expect(onCoalescedArrival).toHaveBeenCalledTimes(2);
    registry.dispose();
  });
});
