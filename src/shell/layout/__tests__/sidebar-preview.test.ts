import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, shallowRef } from "vue";

import {
  SIDEBAR_COLLAPSE_COOLDOWN_MS,
  SIDEBAR_PREVIEW_CLOSE_DELAY_MS,
  SIDEBAR_PREVIEW_OPEN_DELAY_MS,
  useSidebarPreview,
} from "../use-sidebar-preview";

describe("useSidebarPreview", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens preview after hovering a trigger zone and keeps it open while moving to toolbar controls", () => {
    const scope = effectScope();
    const pinned = shallowRef(false);
    const preview = scope.run(() => useSidebarPreview({ pinned }))!;

    preview.enterZone("toggle");
    vi.advanceTimersByTime(SIDEBAR_PREVIEW_OPEN_DELAY_MS - 1);
    expect(preview.previewOpen.value).toBe(false);

    vi.advanceTimersByTime(1);
    expect(preview.previewOpen.value).toBe(true);

    // Staying on the toggle button must not corrupt state or close the preview.
    vi.advanceTimersByTime(SIDEBAR_PREVIEW_CLOSE_DELAY_MS * 2);
    expect(preview.previewOpen.value).toBe(true);

    // Moving from toggle -> sidebar surface -> back/forward controls keeps the preview open.
    preview.enterZone("surface");
    preview.leaveZone("toggle");
    preview.enterZone("controls");
    preview.leaveZone("surface");

    vi.advanceTimersByTime(SIDEBAR_PREVIEW_CLOSE_DELAY_MS * 2);
    expect(preview.previewOpen.value).toBe(true);

    // Leaving the controls onto the main stage schedules close after the grace delay.
    preview.leaveZone("controls");
    vi.advanceTimersByTime(SIDEBAR_PREVIEW_CLOSE_DELAY_MS - 1);
    expect(preview.previewOpen.value).toBe(true);

    vi.advanceTimersByTime(1);
    expect(preview.previewOpen.value).toBe(false);
    scope.stop();
  });

  it("never opens preview when hovering back/forward controls directly while collapsed", () => {
    const scope = effectScope();
    const pinned = shallowRef(false);
    const preview = scope.run(() => useSidebarPreview({ pinned }))!;

    preview.enterZone("controls");
    vi.advanceTimersByTime(SIDEBAR_PREVIEW_OPEN_DELAY_MS * 2);
    expect(preview.previewOpen.value).toBe(false);

    preview.leaveZone("controls");
    scope.stop();
  });

  it("clears the unmounting edge hotzone on open while closing once the pointer leaves the surface", () => {
    const scope = effectScope();
    const pinned = shallowRef(false);
    const preview = scope.run(() => useSidebarPreview({ pinned }))!;

    preview.enterZone("edge");
    vi.advanceTimersByTime(SIDEBAR_PREVIEW_OPEN_DELAY_MS);
    expect(preview.previewOpen.value).toBe(true);

    // Edge hotzone unmounted without pointerleave; entering and leaving surface still closes cleanly.
    preview.enterZone("surface");
    preview.leaveZone("surface");
    vi.advanceTimersByTime(SIDEBAR_PREVIEW_CLOSE_DELAY_MS);
    expect(preview.previewOpen.value).toBe(false);
    scope.stop();
  });

  it("respects collapse cooldown and resets immediately when pinned", async () => {
    const scope = effectScope();
    const pinned = shallowRef(false);
    const preview = scope.run(() => useSidebarPreview({ pinned }))!;

    preview.beginCollapseCooldown();
    preview.enterZone("toggle");
    vi.advanceTimersByTime(SIDEBAR_COLLAPSE_COOLDOWN_MS - 1);
    expect(preview.previewOpen.value).toBe(false);

    preview.leaveZone("toggle");
    vi.advanceTimersByTime(1);
    preview.enterZone("toggle");
    vi.advanceTimersByTime(SIDEBAR_PREVIEW_OPEN_DELAY_MS);
    expect(preview.previewOpen.value).toBe(true);

    pinned.value = true;
    await nextTick();
    expect(preview.previewOpen.value).toBe(false);
    scope.stop();
  });
});
