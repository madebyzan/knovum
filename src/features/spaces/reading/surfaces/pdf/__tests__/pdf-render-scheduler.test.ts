import { describe, expect, it, vi } from "vitest";

import { WORKSPACE_MEMORY_POLICY } from "../../../../session/workspace-memory-policy";
import { createPdfRenderScheduler } from "../pdf-render-scheduler";

function createFakeViewer(pageCount: number) {
  const resets: number[] = [];
  const pages = Array.from({ length: pageCount }, (_, index) => ({
    id: index + 1,
    renderingState: 3,
    cancelRendering: vi.fn<() => void>(),
    reset: vi.fn<() => void>(() => {
      resets.push(index + 1);
    }),
    pdfPage: { cleanup: vi.fn<() => void>() },
  }));
  const renderHighestPriority = vi.fn<() => boolean>(() => true);
  const viewer = {
    currentPageNumber: 1,
    pagesCount: pageCount,
    getPageView: (index: number) => pages[index],
    update: vi.fn<() => void>(),
    renderingQueue: { renderHighestPriority },
  };
  return { viewer, pages, resets, renderHighestPriority };
}

describe("pdf render scheduler", () => {
  it("keeps normal reading scrolls active and only gates extreme flick scrubbing", () => {
    vi.useFakeTimers();
    let now = 1000;
    const nowSpy = vi.spyOn(performance, "now").mockImplementation(() => now);
    const container = document.createElement("div");
    const { viewer, renderHighestPriority } = createFakeViewer(10);
    const scheduler = createPdfRenderScheduler(container, viewer, "active");

    try {
      // Normal reading scroll (~1500 px/s): must NOT block pdf.js look-ahead rendering.
      container.scrollTop = 0;
      container.dispatchEvent(new Event("scroll"));
      now += 100;
      container.scrollTop = 150;
      container.dispatchEvent(new Event("scroll"));
      expect(viewer.renderingQueue.renderHighestPriority()).toBe(true);
      expect(renderHighestPriority).toHaveBeenCalledTimes(1);

      // Extreme flick (>4800 px/s): gates intermediate renders briefly, then resumes after idle.
      now += 20;
      container.scrollTop = 350;
      container.dispatchEvent(new Event("scroll"));
      expect(viewer.renderingQueue.renderHighestPriority()).toBe(false);

      vi.advanceTimersByTime(60);
      expect(viewer.update).toHaveBeenCalled();
      expect(viewer.renderingQueue.renderHighestPriority()).toBe(true);
    } finally {
      scheduler.dispose();
      nowSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it("retains pages within pdfOffscreenPageRadius when reclaiming distant pages", () => {
    const container = document.createElement("div");
    const { viewer, resets } = createFakeViewer(20);
    viewer.currentPageNumber = 10;
    const scheduler = createPdfRenderScheduler(container, viewer, "active");

    try {
      expect(WORKSPACE_MEMORY_POLICY.pdfOffscreenPageRadius).toBeGreaterThanOrEqual(6);
      scheduler.setActive(false);
      // When inactive, keeps current page +/- 1 warm and reclaims the rest.
      expect(resets).not.toContain(9);
      expect(resets).not.toContain(10);
      expect(resets).not.toContain(11);
      expect(resets).toContain(1);
      expect(resets).toContain(20);
    } finally {
      scheduler.dispose();
    }
  });
});
