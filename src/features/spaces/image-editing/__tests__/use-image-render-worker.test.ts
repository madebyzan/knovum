import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";

import type { ImageRenderRequest } from "../image-render-worker";
import { useImageRenderWorker } from "../use-image-render-worker";

class FakeWorker extends EventTarget {
  static instances: FakeWorker[] = [];
  terminated = false;
  posted: ImageRenderRequest[] = [];

  constructor() {
    super();
    FakeWorker.instances.push(this);
  }

  postMessage(request: ImageRenderRequest) {
    this.posted.push(request);
  }

  terminate() {
    this.terminated = true;
  }

  emitError(message: string) {
    const event = new Event("error") as ErrorEvent;
    Object.defineProperty(event, "message", { value: message });
    this.dispatchEvent(event);
  }

  emitBitmap(bitmap: ImageBitmap) {
    this.dispatchEvent(new MessageEvent("message", { data: { bitmap } }));
  }
}

function makeFakeBitmap(tag: string): ImageBitmap {
  return { tag, width: 10, height: 10, close: vi.fn<() => void>() } as unknown as ImageBitmap;
}

describe("useImageRenderWorker", () => {
  const originalWorker = globalThis.Worker;

  beforeEach(() => {
    FakeWorker.instances = [];
    vi.stubGlobal("Worker", FakeWorker as unknown as typeof Worker);
  });

  afterEach(() => {
    vi.stubGlobal("Worker", originalWorker);
  });

  it("spawns lazily and recovers by respawning a fresh worker after an error", async () => {
    const scope = effectScope();
    try {
      const api = scope.run(() => useImageRenderWorker())!;
      expect(FakeWorker.instances).toHaveLength(0);

      const ownerA = {};
      const ownerB = {};
      const firstRequest = api.render(
        ownerA,
        async () => ({ image: makeFakeBitmap("in-1") }) as unknown as ImageRenderRequest,
        true,
      );
      const queuedRequest = api.render(
        ownerB,
        async () => ({ image: makeFakeBitmap("in-2") }) as unknown as ImageRenderRequest,
        false,
      );

      await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(1));
      const firstWorker = FakeWorker.instances[0]!;
      await vi.waitFor(() => expect(firstWorker.posted).toHaveLength(1));

      firstWorker.emitError("worker crashed");
      await expect(firstRequest).rejects.toThrow("worker crashed");
      await expect(queuedRequest).rejects.toThrow("worker crashed");
      expect(firstWorker.terminated).toBe(true);

      const outputBitmap = makeFakeBitmap("out-ok");
      const recovered = api.render(
        ownerA,
        async () => ({ image: makeFakeBitmap("in-3") }) as unknown as ImageRenderRequest,
        true,
      );
      await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(2));
      const secondWorker = FakeWorker.instances[1]!;
      await vi.waitFor(() => expect(secondWorker.posted).toHaveLength(1));
      secondWorker.emitBitmap(outputBitmap);

      await expect(recovered).resolves.toBe(outputBitmap);
    } finally {
      scope.stop();
    }
  });
});
