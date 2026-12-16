import { onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

/**
 * Grace window before suspending an inactive reading surface.
 * Instant back-and-forth flips reuse the mounted surface; sustained tab/Space switches
 * unmount ALL reading surface types (PDF, Word/DOCX, Slides, Website WebView, Video/Audio
 * Transcript, Spreadsheet, Code, Markdown, Image, Document) after capturing their exact
 * `ReaderViewState`, dropping background DOM, Canvas, WebView, and media-decoder memory to zero.
 */
const INACTIVE_SUSPEND_DELAY_MS = 150;

export interface ReaderSurfaceSuspensionOptions {
  active: MaybeRefOrGetter<boolean>;
  onBeforeSuspend: () => void;
}

export function useReaderSurfaceSuspension(options: ReaderSurfaceSuspensionOptions) {
  const surfaceMounted = shallowRef(toValue(options.active));
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;

  function cancelPendingSuspend() {
    if (suspendTimer !== undefined) {
      clearTimeout(suspendTimer);
      suspendTimer = undefined;
    }
  }

  watch(
    () => toValue(options.active),
    (active) => {
      cancelPendingSuspend();
      if (active) {
        surfaceMounted.value = true;
        return;
      }
      if (!surfaceMounted.value) return;
      options.onBeforeSuspend();
      suspendTimer = setTimeout(() => {
        suspendTimer = undefined;
        if (toValue(options.active)) return;
        options.onBeforeSuspend();
        surfaceMounted.value = false;
      }, INACTIVE_SUSPEND_DELAY_MS);
    },
    { flush: "sync" },
  );

  onScopeDispose(cancelPendingSuspend);

  return { surfaceMounted };
}
