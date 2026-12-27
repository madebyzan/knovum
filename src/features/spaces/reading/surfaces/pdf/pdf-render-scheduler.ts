import { WORKSPACE_MEMORY_POLICY } from "../../../session/workspace-memory-policy";

/**
 * Pause intermediate page renders only during extreme flick-scrubbing (>4800 px/s) so normal
 * trackpad reading scrolls keep pdf.js's look-ahead page rendering active and flicker-free.
 */
const SCROLL_IDLE_RENDER_DELAY_MS = 48;
const FAST_SCROLL_VELOCITY_PX_PER_SEC = 4800;
/** RenderingStates.RUNNING in pdf.js */
const PDF_RENDERING_RUNNING = 2;
/** RenderingStates.FINISHED in pdf.js */
const PDF_RENDERING_FINISHED = 3;

interface SchedulablePdfPageView {
  id?: number;
  renderingState?: number;
  cancelRendering?: () => void;
  reset?: (options?: {
    keepZoomLayer?: boolean;
    keepAnnotationLayer?: boolean;
    keepAnnotationEditorLayer?: boolean;
  }) => void;
  pdfPage?: { cleanup?: () => void };
}

interface SchedulablePdfRenderingQueue {
  renderHighestPriority?: (currentlyVisiblePages?: unknown) => boolean;
}

interface SchedulablePdfViewer {
  currentPageNumber: number;
  pagesCount: number;
  getPageView(index: number): SchedulablePdfPageView | undefined;
  update(): void;
  renderingQueue?: SchedulablePdfRenderingQueue;
}

export function scheduleIdle(callback: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(() => callback(), { timeout: 400 });
    return () => cancelIdleCallback(id);
  }
  const timer = setTimeout(callback, 120);
  return () => clearTimeout(timer);
}

function reclaimOffscreenPageView(
  pageView: SchedulablePdfPageView | undefined,
  fallbackPageNumber: number,
  centerPage: number,
  radius: number,
) {
  if (!pageView || pageView.renderingState !== PDF_RENDERING_FINISHED) return;
  if (Math.abs((pageView.id ?? fallbackPageNumber) - centerPage) <= radius) return;
  pageView.reset?.({
    keepZoomLayer: false,
    keepAnnotationLayer: false,
    keepAnnotationEditorLayer: false,
  });
  pageView.pdfPage?.cleanup?.();
}

/**
 * Coordinates fast-flick rendering gating, active-tab render cancellation, and offscreen page
 * canvas reclamation using `PDFViewer`'s public page-view API.
 */
export function createPdfRenderScheduler(
  container: HTMLElement,
  viewer: SchedulablePdfViewer,
  initialState: "active" | "inactive",
) {
  let active = initialState === "active";
  let fastScrolling = false;
  let disposed = false;
  let lastScrollTop = container.scrollTop;
  let lastScrollTime = 0;
  let scrollIdleTimer: ReturnType<typeof setTimeout> | undefined;
  let cancelIdlePageCleanup: (() => void) | undefined;

  const renderingQueue = viewer.renderingQueue;
  const originalRenderHighestPriority =
    renderingQueue && typeof renderingQueue.renderHighestPriority === "function"
      ? renderingQueue.renderHighestPriority
      : undefined;
  if (renderingQueue && originalRenderHighestPriority) {
    const boundRenderHighestPriority = originalRenderHighestPriority.bind(renderingQueue);
    renderingQueue.renderHighestPriority = (currentlyVisiblePages?: unknown) => {
      if (disposed || !active || fastScrolling) return false;
      return boundRenderHighestPriority(currentlyVisiblePages);
    };
  }

  function clearScrollTimer() {
    if (scrollIdleTimer === undefined) return;
    clearTimeout(scrollIdleTimer);
    scrollIdleTimer = undefined;
  }

  function resumeRendering() {
    if (disposed || !active) return;
    viewer.update();
    renderingQueue?.renderHighestPriority?.();
  }

  function cancelPendingPageRenders() {
    const count = viewer.pagesCount || 0;
    for (let index = 0; index < count; index += 1) {
      const pageView = viewer.getPageView(index);
      if (pageView?.renderingState === PDF_RENDERING_RUNNING) {
        pageView.cancelRendering?.();
      }
    }
  }

  function cleanupDistantPages(
    centerPage: number,
    radius: number = WORKSPACE_MEMORY_POLICY.pdfOffscreenPageRadius,
  ) {
    const count = viewer.pagesCount || 0;
    if (count <= radius * 2 + 1) return;
    for (let index = 0; index < count; index += 1) {
      reclaimOffscreenPageView(viewer.getPageView(index), index + 1, centerPage, radius);
    }
  }

  function handleContainerScroll() {
    if (disposed || !active) return;
    const now = performance.now();
    const top = container.scrollTop;
    const dt = now - lastScrollTime;
    const velocity = dt > 0 && dt < 250 ? (Math.abs(top - lastScrollTop) / dt) * 1000 : 0;
    lastScrollTop = top;
    lastScrollTime = now;
    if (velocity >= FAST_SCROLL_VELOCITY_PX_PER_SEC) {
      fastScrolling = true;
    }
    clearScrollTimer();
    scrollIdleTimer = setTimeout(() => {
      scrollIdleTimer = undefined;
      const wasFastScrolling = fastScrolling;
      fastScrolling = false;
      cleanupDistantPages(viewer.currentPageNumber || 1);
      if (wasFastScrolling) resumeRendering();
    }, SCROLL_IDLE_RENDER_DELAY_MS);
  }

  container.addEventListener("scroll", handleContainerScroll, { passive: true });

  return {
    setActive(nextActive: boolean) {
      active = nextActive;
      if (!nextActive) {
        clearScrollTimer();
        fastScrolling = false;
        cancelPendingPageRenders();
        // Keep only current page ±1 warm for instant switch-back; free all other canvases immediately.
        cleanupDistantPages(viewer.currentPageNumber || 1, 1);
      } else {
        resumeRendering();
      }
    },
    schedulePageCleanup(pageNumber: number) {
      cancelIdlePageCleanup?.();
      cancelIdlePageCleanup = scheduleIdle(() => {
        cancelIdlePageCleanup = undefined;
        if (!disposed && active && !fastScrolling) cleanupDistantPages(pageNumber);
      });
    },
    dispose() {
      disposed = true;
      active = false;
      clearScrollTimer();
      container.removeEventListener("scroll", handleContainerScroll);
      if (renderingQueue && originalRenderHighestPriority) {
        renderingQueue.renderHighestPriority = originalRenderHighestPriority;
      }
      cancelPendingPageRenders();
      cancelIdlePageCleanup?.();
      cancelIdlePageCleanup = undefined;
    },
  };
}
