import { isEqual } from "es-toolkit";
import {
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl as convertFileSrc } from "../../../../../../foundation/desktop/asset-url";
import { getErrorMessage } from "../../../../../../foundation/errors/error-format";
import { toast } from "../../../../../../shared/ui/toast";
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

function nextPaintFrame(): Promise<void> {
  if (typeof requestAnimationFrame !== "function") return Promise.resolve();
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * Owns the pdf.js session lifecycle, area cropping, and view/outline/search state.
 * Works seamlessly inside the bounded LRU `<KeepAlive>` reader pool via `onDeactivated`/`onActivated`
 * while `pdf-document-cache` preserves parsed documents across evictions.
 */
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

  async function closeSession() {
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

  async function start(containerEl: HTMLDivElement, viewerEl: HTMLDivElement, path: string) {
    const token = ++activeToken;
    await closeSession();
    if (token !== activeToken) return;
    pageCount.value = 0;
    failure.value = undefined;
    outlineBookmarks.value = [];
    findMatches.value = { current: 0, total: 0 };
    // Yield one frame so the Reader Dock slide-in transition and skeleton paint immediately at 60/120fps.
    await nextPaintFrame();
    if (token !== activeToken) return;
    const initialViewState = options.getViewState?.();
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
      session.value?.setActive(active);
    },
    { flush: "sync" },
  );
  let deactivatedScrollTop: number | undefined;
  let deactivatedLocateNonce: number | undefined;
  let deactivatedViewState: PdfReaderViewState | undefined;
  let restoreScrollFrame: number | undefined;

  function cancelRestoreScrollFrame() {
    if (restoreScrollFrame === undefined) return;
    cancelAnimationFrame(restoreScrollFrame);
    restoreScrollFrame = undefined;
  }

  function restoreDeactivatedScroll(containerEl: HTMLDivElement | null) {
    const targetScrollTop = deactivatedScrollTop;
    if (!containerEl || targetScrollTop === undefined || targetScrollTop <= 0) return;
    if (options.getLocateNonce?.() !== deactivatedLocateNonce) return;
    if (!isEqual(options.getViewState?.(), deactivatedViewState)) return;
    containerEl.scrollTop = targetScrollTop;
    cancelRestoreScrollFrame();
    restoreScrollFrame = requestAnimationFrame(() => {
      restoreScrollFrame = undefined;
      if (containerEl.isConnected) containerEl.scrollTop = targetScrollTop;
    });
  }

  onDeactivated(() => {
    cancelRestoreScrollFrame();
    const containerEl = toValue(options.container);
    deactivatedScrollTop = containerEl ? containerEl.scrollTop : undefined;
    deactivatedLocateNonce = options.getLocateNonce?.();
    deactivatedViewState = options.getViewState?.();
    session.value?.setActive(false);
  });
  onActivated(() => {
    restoreDeactivatedScroll(toValue(options.container));
    if (options.getActive?.() ?? true) session.value?.setActive(true);
  });

  watch(
    [() => toValue(options.container), () => toValue(options.viewer), options.getPath],
    ([containerEl, viewerEl, path]) => {
      if (containerEl && viewerEl && path) {
        currentPage.value = options.getViewState?.()?.page ?? options.getInitialPage() ?? 1;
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
    ([page, passage, viewState, locateNonce], [, , previousViewState, previousLocateNonce]) => {
      if (!session.value) return;
      const locateChanged = locateNonce !== previousLocateNonce;
      if (locateChanged && page !== undefined) {
        session.value.navigate(page, passage);
        return;
      }
      if (viewState && !isEqual(viewState, previousViewState) && locateChanged) {
        session.value.restoreViewState(viewState);
        spreadMode.value = viewState.spreadMode ?? spreadMode.value;
        return;
      }
      if (!viewState && page !== undefined) session.value.navigate(page, passage);
    },
  );

  onBeforeUnmount(() => {
    cancelRestoreScrollFrame();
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
