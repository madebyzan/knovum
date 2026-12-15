import { useDebounceFn, useResizeObserver } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { computed, nextTick, onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { toDesktopAssetUrl as convertFileSrc } from "../../../../foundation/desktop/asset-url";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { DocxOutlineDocument } from "../docx-outline";

async function fetchDocxWithRenderer(path: string, signal: AbortSignal) {
  const [response, docx] = await Promise.all([
    fetch(convertFileSrc(path), { signal }),
    import("docx-preview"),
  ]);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return { buffer: await response.arrayBuffer(), docx };
}

/** Owns abortable `.docx` rendering via `docx-preview`, fit-to-width zoom, and DOM memory cleanup. */
export function useDocxPreview(options: {
  scroller: MaybeRefOrGetter<HTMLDivElement | null>;
  host: MaybeRefOrGetter<HTMLDivElement | null>;
  styleHost: MaybeRefOrGetter<HTMLDivElement | null>;
  assetPath: () => string | undefined;
  active: MaybeRefOrGetter<boolean>;
  onRendered?: (doc?: DocxOutlineDocument) => void;
}) {
  const rendering = shallowRef(false);
  const failure = shallowRef<string>();
  const zoom = shallowRef(1);
  const manualZoom = shallowRef(false);
  let renderToken = 0;
  let fetchController: AbortController | undefined;
  let renderedPath: string | undefined;

  const zoomPercent = computed(() => Math.round(zoom.value * 100));

  function clearHosts() {
    toValue(options.host)?.replaceChildren();
    toValue(options.styleHost)?.replaceChildren();
  }

  function fitToWidth() {
    const scroller = toValue(options.scroller);
    const page = toValue(options.host)?.querySelector<HTMLElement>("section.knovum-docx");
    if (!scroller || !page) return;
    const pageWidth = page.offsetWidth;
    const available = scroller.clientWidth - 28;
    if (pageWidth <= 0 || available <= 0) return;
    zoom.value = Number(clamp(available / pageWidth, 0.45, 1).toFixed(3));
  }

  function adjustZoom(delta: number) {
    manualZoom.value = true;
    zoom.value = clamp(Number((zoom.value + delta).toFixed(2)), 0.45, 1.6);
  }

  function resetFit() {
    manualZoom.value = false;
    fitToWidth();
  }

  async function renderIntoHosts(
    path: string,
    host: HTMLDivElement,
    styleHost: HTMLDivElement,
    token: number,
  ) {
    const controller = new AbortController();
    fetchController = controller;
    const { buffer, docx } = await fetchDocxWithRenderer(path, controller.signal);
    if (token !== renderToken || !host.isConnected) return;
    clearHosts();
    const renderedDoc = (await docx.renderAsync(buffer, host, styleHost, {
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: true,
      breakPages: true,
      className: "knovum-docx",
    })) as DocxOutlineDocument | undefined;
    if (token !== renderToken) return;
    renderedPath = path;
    manualZoom.value = false;
    await nextTick();
    fitToWidth();
    options.onRendered?.(renderedDoc);
  }

  async function render(path: string) {
    const host = toValue(options.host);
    const styleHost = toValue(options.styleHost);
    if (!host || !styleHost) return;
    fetchController?.abort();
    const token = ++renderToken;
    rendering.value = true;
    failure.value = undefined;
    try {
      await renderIntoHosts(path, host, styleHost, token);
    } catch (error) {
      if (!fetchController?.signal.aborted && token === renderToken) {
        renderedPath = undefined;
        failure.value = getErrorMessage(error);
      }
    } finally {
      if (token === renderToken) rendering.value = false;
    }
  }

  const debouncedFitToWidth = useDebounceFn(() => {
    if (!manualZoom.value && toValue(options.active)) fitToWidth();
  }, 150);

  useResizeObserver(options.scroller, debouncedFitToWidth);

  watch(
    [() => toValue(options.host), options.assetPath, () => toValue(options.active)],
    ([host, path, isActive]) => {
      if (!isActive || !host || !path) return;
      if (path === renderedPath) {
        if (!manualZoom.value) void nextTick(fitToWidth);
        return;
      }
      void render(path);
    },
    { immediate: true, flush: "post" },
  );

  onBeforeUnmount(() => {
    renderToken += 1;
    fetchController?.abort();
    renderedPath = undefined;
    clearHosts();
  });

  return { rendering, failure, zoom, zoomPercent, adjustZoom, resetFit };
}
