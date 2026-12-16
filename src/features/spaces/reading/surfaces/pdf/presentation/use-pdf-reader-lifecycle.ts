import { onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { toDesktopAssetUrl as convertFileSrc } from "../../../../../../foundation/desktop/asset-url";
import { getErrorMessage } from "../../../../../../foundation/errors/error-format";
import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import type { PdfNormalizedRect } from "../../../../model/reading/pdf-rect-geometry";
import { getCanvasEditorSession } from "../../../../session/canvas/editor-session";
import { useSpaceStore } from "../../../../session/space-store";
import { capturePdfAreaToCanvas } from "../pdf-area-capture";
import type {
  PdfReaderSession,
  PdfReaderViewState,
  PdfSearchMatches,
  PdfSpreadMode,
} from "../pdf-editor-params";
import type { PdfBookmark } from "../pdf-outline";
import { openPdfReader } from "../pdf-reader-session";

export interface PdfLifecycleOptions {
  container: MaybeRefOrGetter<HTMLDivElement | null>;
  viewer: MaybeRefOrGetter<HTMLDivElement | null>;
  getActive?: () => boolean;
  getNode: () => SpaceCanvasNode | undefined;
  getPath: () => string;
  getInitialPage: () => number | undefined;
  getLocateNonce?: () => number | undefined;
  getPassage: () => string | undefined;
  getViewState?: () => PdfReaderViewState | undefined;
  onPageChange: (page: number) => void;
  onPageRendered: (page: number) => void;
  onAnnotationLayerRendered?: (page: number) => void;
}

/**
 * Grace window before releasing PDFViewer Canvas2D bitmaps when a tab becomes inactive.
 * Brief tab flips reuse the live viewer; sustained tab switches release 100% of WKWebView
 * PDF Canvas memory while `pdf-document-cache` retains the parsed `PDFDocumentProxy` for <5ms restore.
 */
const INACTIVE_VIEWER_TEARDOWN_MS = 150;

function nextPaintFrame(): Promise<void> {
  if (typeof requestAnimationFrame !== "function") return Promise.resolve();
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** Owns the pdf.js session lifecycle, area cropping, and view/outline/search state. */
export function usePdfReaderLifecycle(options: PdfLifecycleOptions) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const session = shallowRef<PdfReaderSession>();
  const currentPage = shallowRef(options.getViewState?.()?.page ?? options.getInitialPage() ?? 1);
  const pageCount = shallowRef(0);
  const scalePercent = shallowRef(100);
  const spreadMode = shallowRef<PdfSpreadMode>(0);
  const failure = shallowRef<string>();
  const outlineBookmarks = shallowRef<readonly PdfBookmark[]>([]);
  const findMatches = shallowRef<PdfSearchMatches>({ current: 0, total: 0 });
  let activeToken = 0;
  let inactiveTeardownTimer: ReturnType<typeof setTimeout> | undefined;
  let savedInactiveViewState: PdfReaderViewState | undefined;
  let suspendedForInactive = false;

  function cancelInactiveTeardown() {
    if (inactiveTeardownTimer !== undefined) {
      clearTimeout(inactiveTeardownTimer);
      inactiveTeardownTimer = undefined;
    }
  }

  async function closeSession() {
    cancelInactiveTeardown();
    const active = session.value;
    session.value = undefined;
    if (active) await active.close();
  }

  function resolveStartPage(initialViewState: PdfReaderViewState | undefined): number {
    if (initialViewState?.page) return initialViewState.page;
    return currentPage.value || (options.getInitialPage() ?? 1);
  }

  function commitOpenedSession(
    opened: PdfReaderSession,
    token: number,
    initialViewState: PdfReaderViewState | undefined,
  ): Promise<void> | undefined {
    if (token !== activeToken) return opened.close();
    opened.setActive(options.getActive?.() ?? true);
    session.value = opened;
    spreadMode.value = initialViewState?.spreadMode ?? 0;
    return undefined;
  }

  async function start(
    containerEl: HTMLDivElement,
    viewerEl: HTMLDivElement,
    path: string,
    overrideViewState?: PdfReaderViewState,
  ) {
    cancelInactiveTeardown();
    suspendedForInactive = false;
    const token = ++activeToken;
    await closeSession();
    if (token !== activeToken) return;
    if (!(options.getActive?.() ?? true)) {
      suspendedForInactive = true;
      return;
    }
    pageCount.value = 0;
    failure.value = undefined;
    outlineBookmarks.value = [];
    // Yield one frame so the Reader Dock slide-in transition and skeleton paint immediately at 60/120fps.
    await nextPaintFrame();
    if (token !== activeToken) return;
    if (!(options.getActive?.() ?? true)) {
      suspendedForInactive = true;
      return;
    }
    const initialViewState = overrideViewState ?? options.getViewState?.();
    try {
      const opened = await openPdfReader({
        container: containerEl,
        viewer: viewerEl,
        url: convertFileSrc(path),
        page: resolveStartPage(initialViewState),
        passage: options.getPassage(),
        active: options.getActive?.() ?? true,
        initialViewState,
        onPageChange(current, total) {
          if (token !== activeToken) return;
          currentPage.value = current;
          pageCount.value = total;
          options.onPageChange(current);
        },
        onPageRendered(page) {
          if (token === activeToken) options.onPageRendered(page);
        },
        onAnnotationLayerRendered(page) {
          if (token === activeToken) options.onAnnotationLayerRendered?.(page);
        },
        onScaleChange(percent) {
          if (token === activeToken) scalePercent.value = percent;
        },
        onOutline(bookmarks) {
          if (token === activeToken) outlineBookmarks.value = bookmarks;
        },
        onMatches(matches) {
          if (token === activeToken) findMatches.value = matches;
        },
      });
      await commitOpenedSession(opened, token, initialViewState);
    } catch (error) {
      if (token === activeToken) failure.value = getErrorMessage(error);
    }
  }

  async function captureArea(pageNumber: number, rect: PdfNormalizedRect) {
    const node = options.getNode();
    if (!session.value || !node) return;
    try {
      const created = await capturePdfAreaToCanvas(session.value, node, pageNumber, rect);
      if (!created) return;
      toast.success(t("spaces.conversation.capture.saved"), {
        action: {
          label: t("spaces.conversation.capture.show"),
          onClick: () => {
            store.requestReveal([created.id], "focus");
            getCanvasEditorSession().selectNodes([created.id]);
          },
        },
      });
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  function setSpread(mode: PdfSpreadMode) {
    spreadMode.value = mode;
    session.value?.setSpreadMode(mode);
  }

  watch(
    () => options.getActive?.() ?? true,
    (active) => {
      if (!active) {
        session.value?.setActive(false);
        const captured = session.value?.captureViewState();
        if (captured) savedInactiveViewState = captured;
        cancelInactiveTeardown();
        inactiveTeardownTimer = setTimeout(() => {
          inactiveTeardownTimer = undefined;
          if (options.getActive?.() ?? true) return;
          if (!session.value) return;
          savedInactiveViewState = session.value.captureViewState() ?? savedInactiveViewState;
          suspendedForInactive = true;
          activeToken += 1;
          void closeSession();
        }, INACTIVE_VIEWER_TEARDOWN_MS);
        return;
      }

      cancelInactiveTeardown();
      if (session.value) {
        session.value.setActive(true);
        return;
      }
      const containerEl = toValue(options.container);
      const viewerEl = toValue(options.viewer);
      const path = options.getPath();
      if (containerEl && viewerEl && path && suspendedForInactive) {
        const restoreState = savedInactiveViewState;
        savedInactiveViewState = undefined;
        void start(containerEl, viewerEl, path, restoreState);
      }
    },
    { flush: "sync" },
  );

  watch(
    [() => toValue(options.container), () => toValue(options.viewer), options.getPath],
    ([containerEl, viewerEl, path]) => {
      savedInactiveViewState = undefined;
      if (containerEl && viewerEl && path) {
        currentPage.value = options.getViewState?.()?.page ?? options.getInitialPage() ?? 1;
        if (!(options.getActive?.() ?? true)) {
          suspendedForInactive = true;
          return;
        }
        void start(containerEl, viewerEl, path);
      } else if (session.value) {
        void closeSession();
      }
    },
    { immediate: true, flush: "post" },
  );

  watch(
    () =>
      [
        options.getInitialPage(),
        options.getPassage(),
        options.getViewState?.(),
        options.getLocateNonce?.(),
      ] as const,
    ([page, passage, viewState]) => {
      if (!session.value) return;
      if (viewState) {
        session.value.restoreViewState(viewState);
        spreadMode.value = viewState.spreadMode ?? spreadMode.value;
        return;
      }
      if (page !== undefined) session.value.navigate(page, passage);
    },
  );

  onBeforeUnmount(() => {
    cancelInactiveTeardown();
    activeToken += 1;
    void closeSession();
  });

  return {
    session,
    currentPage,
    pageCount,
    scalePercent,
    spreadMode,
    failure,
    outlineBookmarks,
    findMatches,
    captureArea,
    setSpread,
  };
}
