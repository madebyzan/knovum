import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, shallowRef } from "vue";

import { CONTENT_SETTLE_ADMISSION_DELAY_MS, useContentAdmission } from "../scene/use-content-admission";
import { admitVisibleIds, CONTENT_MOUNT_BUDGET } from "../scene/visibility-admission";
import { createCanvasCamera } from "../viewport/canvas-camera";
import { useTestAnimationFrames } from "./support/animation-frames";

function ids(count: number, offset = 0) {
  return new Set(Array.from({ length: count }, (_, index) => `node-${index + offset}`));
}

describe("visibility admission", () => {
  it("admits at most the budget, discards in full and reports a remaining backlog", () => {
    const admitted = admitVisibleIds(new Set(["kept", "dropped"]), ids(10), 3);

    expect(admitted).toEqual({ ids: ids(3), pending: true });
    expect(admitVisibleIds(ids(3), ids(3), 3)).toBeUndefined();
    expect(admitVisibleIds(ids(4), ids(3), 0)).toEqual({ ids: ids(3), pending: false });
  });
});

describe("content admission", () => {
  let frames: ReturnType<typeof useTestAnimationFrames>;

  beforeEach(() => {
    vi.useFakeTimers();
    frames = useTestAnimationFrames();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("freezes DOM mounting while the camera moves and drains in budgeted frames after resting", async () => {
    const camera = createCanvasCamera({ x: 0, y: 0, zoom: 1 });
    const target = shallowRef<ReadonlySet<string>>(ids(2));
    const scope = effectScope();
    const admitted = scope.run(() => useContentAdmission(camera, target))!;
    try {
      expect(admitted.value).toEqual(ids(2));

      camera.set({ x: 100, y: 0, zoom: 1 });
      frames.run();
      target.value = ids(14);
      await nextTick();
      expect(admitted.value).toEqual(ids(2));

      // Moving camera continues to hold DOM mounts frozen so pan frames stay free of Vue mounts.
      for (const x of [200, 300]) {
        camera.set({ x, y: 0, zoom: 1 });
        frames.run();
        expect(admitted.value).toEqual(ids(2));
      }

      // Brief settle followed by another swipe cancels pending DOM mounts so rapid drags stay smooth.
      camera.settle();
      vi.advanceTimersByTime(CONTENT_SETTLE_ADMISSION_DELAY_MS - 10);
      expect(admitted.value).toEqual(ids(2));
      camera.set({ x: 350, y: 0, zoom: 1 });
      frames.run();
      vi.advanceTimersByTime(CONTENT_SETTLE_ADMISSION_DELAY_MS * 2);
      expect(admitted.value).toEqual(ids(2));

      // Resting past the settle delay admits the first chunk and drains the rest per frame.
      camera.settle();
      vi.advanceTimersByTime(CONTENT_SETTLE_ADMISSION_DELAY_MS);
      expect(admitted.value.size).toBe(2 + CONTENT_MOUNT_BUDGET);
      while (admitted.value.size < 14) {
        frames.run();
      }
      expect(admitted.value).toEqual(ids(14));
      frames.run();
      expect(frames.pending.size).toBe(0);
    } finally {
      scope.stop();
    }
  });

  it("admits a settled camera immediately and stops draining when the scope ends", async () => {
    const camera = createCanvasCamera({ x: 0, y: 0, zoom: 1 });
    const target = shallowRef<ReadonlySet<string>>(new Set());
    const scope = effectScope();
    const admitted = scope.run(() => useContentAdmission(camera, target))!;

    target.value = ids(40);
    await nextTick();
    expect(admitted.value).toEqual(ids(40));
    expect(frames.pending.size).toBe(0);

    camera.set({ x: 10, y: 0, zoom: 1 });
    frames.run();
    target.value = ids(80);
    await nextTick();
    scope.stop();
    frames.run();
    expect(admitted.value).toEqual(ids(40));
  });

  it("hydrates dense initial scenes uniformly from Frame 1 in budgeted chunks", () => {
    const camera = createCanvasCamera({ x: 0, y: 0, zoom: 1 });
    const target = shallowRef<ReadonlySet<string>>(ids(CONTENT_MOUNT_BUDGET * 2 + 2));
    const scope = effectScope();
    const admitted = scope.run(() => useContentAdmission(camera, target, { progressiveInitial: true }))!;
    try {
      expect(admitted.value.size).toBe(CONTENT_MOUNT_BUDGET);
      frames.run();
      expect(admitted.value.size).toBe(CONTENT_MOUNT_BUDGET * 2);
      frames.run();
      expect(admitted.value).toEqual(target.value);
    } finally {
      scope.stop();
    }
  });

  it("defers Space-switch DOM mounts past Frame 0 on camera reset and hydrates from Frame 1", () => {
    const camera = createCanvasCamera({ x: 0, y: 0, zoom: 1 });
    const target = shallowRef<ReadonlySet<string>>(ids(3));
    const scope = effectScope();
    const admitted = scope.run(() => useContentAdmission(camera, target, { progressiveInitial: true }))!;
    try {
      expect(admitted.value).toEqual(ids(3));

      target.value = ids(CONTENT_MOUNT_BUDGET + 2, 100);
      camera.reset({ x: 20, y: 40, zoom: 0.72 });
      expect(admitted.value.size).toBe(0);

      frames.run();
      expect(admitted.value.size).toBe(CONTENT_MOUNT_BUDGET);
      frames.run();
      expect(admitted.value).toEqual(target.value);
    } finally {
      scope.stop();
    }
  });
});
