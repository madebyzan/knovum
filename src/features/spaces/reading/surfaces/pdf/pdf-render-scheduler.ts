import { WORKSPACE_MEMORY_POLICY } from "../../../session/workspace-memory-policy";

/** Pause intermediate page renders while the user is actively flick-scrolling a large PDF. */
const SCROLL_IDLE_RENDER_DELAY_MS = 110;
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

/**
 * Coordinates scroll-idle rendering gating, active-tab render cancellation, and offscreen page
 * canvas reclamation using `PDFViewer`'s public page-view API.
 */
export function createPdfRenderScheduler(
  container: HTMLElement,
  viewer: SchedulablePdfViewer,
  initialActive: boolean,
) {
  let active = initialActive;
  let scrolling = false;
  let disposed = false;
  let scrollIdleTimer: ReturnType<typeof setTimeout> | undefined;
  let cancelIdlePageCleanup: (() => void) | undefined;

  const renderingQueue = viewer.renderingQueue;
  if (renderingQueue && typeof renderingQueue.renderHighestPriority === "function") {
    const baseRenderHighestPriority = renderingQueue.renderHighestPriority.bind(renderingQueue);
    renderingQueue.renderHighestPriority = (currentlyVisiblePages?: unknown) => {
      if (disposed || !active || scrolling) return false;
      return baseRenderHighestPriority(currentlyVisiblePages);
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
    scrolling = true;
    clearScrollTimer();
    scrollIdleTimer = setTimeout(() => {
      scrollIdleTimer = undefined;
      scrolling = false;
      cleanupDistantPages(viewer.currentPageNumber || 1);
      resumeRendering();
    }, SCROLL_IDLE_RENDER_DELAY_MS);
  }

  container.addEventListener("scroll", handleContainerScroll, { passive: true });

  return {
    setActive(nextActive: boolean) {
      active = nextActive;
      if (!nextActive) {
        clearScrollTimer();
        scrolling = false;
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
        if (!disposed && active && !scrolling) cleanupDistantPages(pageNumber);
      });
    },
    dispose() {
      disposed = true;
      active = false;
      clearScrollTimer();
      container.removeEventListener("scroll", handleContainerScroll);
      cancelPendingPageRenders();
      cancelIdlePageCleanup?.();
      cancelIdlePageCleanup = undefined;
    },
  };
}
