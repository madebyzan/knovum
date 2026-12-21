import { CanvasBackend } from "@markmap/canvas";
import { combineGestures, Markmap, panZoomGestures, type Gestures, type ViewOptions } from "@markmap/view";
import { computed, onBeforeUnmount, onMounted, shallowRef, watch, type Ref, type ShallowRef } from "vue";

import { useDocumentTheme } from "../../../../../shared/dom/use-document-theme";
import type { ParsedMarkmapDocument } from "../../../model/mind-map/markmap-document";
import {
  resolveKnovumMarkmapLayout,
  resolveKnovumMarkmapLayoutMetrics,
  resolveKnovumMarkmapTheme,
  type KnovumMarkmapLayoutId,
  type KnovumMarkmapThemeId,
} from "../../../model/mind-map/markmap-theme";

export interface SelectionOverlayRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface UseDocumentMarkmapOptions {
  readonly canvasEl: Readonly<ShallowRef<HTMLCanvasElement | null>>;
  readonly parsed: Readonly<Ref<ParsedMarkmapDocument>>;
  readonly onOpenInDocument: (nodeId: string) => void;
}

export function useDocumentMarkmap(options: UseDocumentMarkmapOptions) {
  const { isDark } = useDocumentTheme();
  const colorScheme = computed<"light" | "dark">(() => (isDark.value ? "dark" : "light"));

  const layoutId = shallowRef<KnovumMarkmapLayoutId>("two-sided");
  const themeId = shallowRef<KnovumMarkmapThemeId>("classic");
  const selectedNodeId = shallowRef<string | undefined>(undefined);
  const selectedOverlay = shallowRef<SelectionOverlayRect | undefined>(undefined);
  const zoomPercent = shallowRef(100);
  const foldedCount = shallowRef(0);

  let markmap: Markmap | undefined;
  let unsubscribers: Array<() => void> = [];

  function syncSelectionOverlay() {
    const id = selectedNodeId.value;
    const screen = id ? markmap?.screenRect(id) : undefined;
    const canvas = options.canvasEl.value;
    if (!screen || !canvas) {
      selectedOverlay.value = undefined;
      return;
    }
    const host = canvas.getBoundingClientRect();
    selectedOverlay.value = {
      x: screen.x - host.x - 4,
      y: screen.y - host.y - 3,
      width: screen.width + 8,
      height: screen.height + 6,
    };
  }

  const gestures: Gestures = combineGestures(panZoomGestures, (instance) => {
    const element = instance.element as HTMLElement;
    const targetOf = ({ clientX, clientY }: MouseEvent) =>
      instance.hitAt(...instance.layoutPoint(clientX, clientY));

    const handleClick = (event: Event) => {
      if (event.defaultPrevented) return;
      const mouse = event as MouseEvent;
      const target = targetOf(mouse);
      if (!target) {
        selectedNodeId.value = undefined;
        return;
      }
      if (target.kind === "toggle") {
        if (!mouse.ctrlKey && !mouse.metaKey) instance.toggle(target.nodeId);
        else if (instance.foldedIds.has(target.nodeId)) instance.expandAll(target.nodeId);
        else instance.foldAll(target.nodeId);
        return;
      }
      if (target.kind === "link") {
        element.ownerDocument.defaultView?.open(target.href, "_blank", "noopener,noreferrer");
        return;
      }
      selectedNodeId.value = target.nodeId;
    };

    const handleDoubleClick = (event: Event) => {
      const target = targetOf(event as MouseEvent);
      if (target?.kind !== "node") return;
      event.preventDefault();
      const entry = options.parsed.value.indexById.get(target.nodeId);
      if (entry?.headingIndex !== undefined || entry?.isRoot) options.onOpenInDocument(target.nodeId);
      else instance.toggle(target.nodeId);
    };

    const handleHover = (event: Event) => {
      const pointer = event as PointerEvent;
      if (pointer.buttons) return;
      element.style.cursor = targetOf(pointer) ? "pointer" : "";
    };

    element.addEventListener("click", handleClick);
    element.addEventListener("dblclick", handleDoubleClick);
    element.addEventListener("pointermove", handleHover);
    return () => {
      element.removeEventListener("click", handleClick);
      element.removeEventListener("dblclick", handleDoubleClick);
      element.removeEventListener("pointermove", handleHover);
      element.style.cursor = "";
    };
  });

  function buildViewOptions(): ViewOptions {
    const foldLevel = options.parsed.value.recommendedFoldLevel;
    const metrics = resolveKnovumMarkmapLayoutMetrics(layoutId.value);
    return {
      theme: resolveKnovumMarkmapTheme(themeId.value),
      layout: resolveKnovumMarkmapLayout(layoutId.value),
      colorScheme: colorScheme.value,
      ...(foldLevel === undefined ? {} : { foldLevel }),
      ...metrics,
      fitPadding: 48,
      fitMaxScale: 1.1,
      minScale: 0.15,
      maxScale: 2.5,
      duration: 240,
      zoom: true,
      pan: true,
      highlight: true,
      gestures,
    };
  }

  onMounted(() => {
    const canvas = options.canvasEl.value;
    if (!canvas) return;
    const instance = Markmap.create(new CanvasBackend(canvas), options.parsed.value.root, buildViewOptions());
    markmap = instance;
    foldedCount.value = instance.foldedIds.size;
    zoomPercent.value = Math.round(instance.transform.k * 100);
    unsubscribers = [
      instance.on("zoom", (transform) => {
        zoomPercent.value = Math.round(transform.k * 100);
        syncSelectionOverlay();
      }),
      instance.on("render", syncSelectionOverlay),
      instance.on("fold", (folded) => {
        foldedCount.value = folded.size;
        syncSelectionOverlay();
      }),
    ];
  });

  onBeforeUnmount(() => {
    for (const unsubscribe of unsubscribers) unsubscribe();
    unsubscribers = [];
    markmap?.destroy();
    markmap = undefined;
  });

  watch(selectedNodeId, syncSelectionOverlay);

  watch(options.parsed, (nextParsed) => {
    if (!markmap) return;
    markmap.setTree(nextParsed.root);
    if (selectedNodeId.value && !nextParsed.indexById.has(selectedNodeId.value)) {
      selectedNodeId.value = undefined;
    }
  });

  watch(colorScheme, () => {
    markmap?.setOptions(buildViewOptions());
  });

  watch([layoutId, themeId], () => {
    if (!markmap) return;
    markmap.setOptions(buildViewOptions());
    markmap.fit();
  });

  function setLayout(next: KnovumMarkmapLayoutId) {
    layoutId.value = next;
  }

  function setTheme(next: KnovumMarkmapThemeId) {
    themeId.value = next;
  }

  function toggleOverviewDepth() {
    if (!markmap) return;
    if (foldedCount.value > 0) markmap.expandAll();
    else markmap.foldToLevel(2);
    markmap.fit();
  }

  function dismissSelection() {
    selectedNodeId.value = undefined;
  }

  return {
    layoutId,
    themeId,
    colorScheme,
    selectedNodeId,
    selectedOverlay,
    zoomPercent,
    foldedCount,
    getResult: () => markmap?.result,
    focusNode: (nodeId: string) => markmap?.focusNode(nodeId),
    zoomIn: () => markmap?.zoomIn(),
    zoomOut: () => markmap?.zoomOut(),
    fit: () => markmap?.fit(),
    setLayout,
    setTheme,
    toggleOverviewDepth,
    dismissSelection,
  };
}
