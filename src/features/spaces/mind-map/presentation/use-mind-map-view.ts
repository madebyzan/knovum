import { CanvasBackend } from "@markmap/canvas";
import type { MarkmapNode, Measurer } from "@markmap/core";
import { createCanvasMeasurer } from "@markmap/render";
import { Markmap, type ViewOptions } from "@markmap/view";
import { computed, onBeforeUnmount, onMounted, shallowRef, watch, type Ref, type ShallowRef } from "vue";

import { useDocumentTheme } from "../../../../shared/dom/use-document-theme";
import { createMindMapContentPlugins } from "../../model/mind-map/content-plugins";
import type { ParsedMindMapDocument } from "../../model/mind-map/document";
import {
  MIND_MAP_LAYOUT_SPACING,
  resolveMindMapLayout,
  resolveMindMapTheme,
  type MindMapLayoutId,
  type MindMapThemeId,
} from "../../model/mind-map/theme";
import { createMindMapGestures, createMindMapKeydownHandler } from "./mind-map-interactions";
import { readMindMapViewPreferences, writeMindMapViewPreferences } from "./mind-map-preferences";

export interface SelectionOverlayRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface UseMindMapViewOptions {
  readonly canvasEl: Readonly<ShallowRef<HTMLCanvasElement | null>>;
  readonly parsed: Readonly<Ref<ParsedMindMapDocument | undefined>>;
  readonly documentKey: Readonly<Ref<string | undefined>>;
  readonly active: Readonly<Ref<boolean>>;
  readonly onOpenInDocument: (nodeId: string) => void;
  readonly onOpenSpaceNode?: ((nodeId: string) => void) | undefined;
  readonly onNodeInteracted: () => void;
}

let sharedMeasurer: Measurer | undefined;

function getSharedMeasurer(): Measurer {
  if (!sharedMeasurer) sharedMeasurer = createCanvasMeasurer();
  return sharedMeasurer;
}

export function useMindMapView(options: UseMindMapViewOptions) {
  const { isDark } = useDocumentTheme();
  const colorScheme = computed<"light" | "dark">(() => (isDark.value ? "dark" : "light"));

  const initialPreferences = readMindMapViewPreferences();
  const layoutId = shallowRef<MindMapLayoutId>(initialPreferences.layoutId);
  const themeId = shallowRef<MindMapThemeId>(initialPreferences.themeId);
  const selectedNodeId = shallowRef<string | undefined>(undefined);
  const selectedOverlay = shallowRef<SelectionOverlayRect | undefined>(undefined);
  const zoomPercent = shallowRef(100);
  const foldedCount = shallowRef(0);
  const hasRendered = shallowRef(false);

  let markmap: Markmap | undefined;
  let appliedRoot: MarkmapNode | undefined;
  let appliedDocKey: string | undefined;
  let unsubscribers: Array<() => void> = [];
  let mounted = false;

  /** Pure-math projection from Markmap's layout rect + current zoom transform (zero DOM reflows). */
  function syncSelectionOverlay() {
    const id = selectedNodeId.value;
    const rect = id ? markmap?.result?.layout.byId.get(id)?.rect : undefined;
    if (!markmap || !rect) {
      selectedOverlay.value = undefined;
      return;
    }
    const transform = markmap.transform;
    selectedOverlay.value = {
      x: transform.applyX(rect.x) - 4,
      y: transform.applyY(rect.y) - 3,
      width: rect.width * transform.k + 8,
      height: rect.height * transform.k + 6,
    };
  }

  const plugins = createMindMapContentPlugins();

  const gestures = createMindMapGestures({
    parsed: options.parsed,
    selectedNodeId,
    onOpenInDocument: options.onOpenInDocument,
    onOpenSpaceNode: options.onOpenSpaceNode,
    onNodeInteracted: options.onNodeInteracted,
  });

  const handleKeydown = createMindMapKeydownHandler({
    getMarkmap: () => markmap,
    parsed: options.parsed,
    selectedNodeId,
    onOpenInDocument: options.onOpenInDocument,
  });

  function buildViewOptions(): ViewOptions {
    const foldLevel = options.parsed.value?.recommendedFoldLevel;
    return {
      measurer: getSharedMeasurer(),
      plugins: [...plugins],
      theme: resolveMindMapTheme(themeId.value),
      layout: resolveMindMapLayout(layoutId.value),
      colorScheme: colorScheme.value,
      ...(foldLevel === undefined ? {} : { foldLevel }),
      ...MIND_MAP_LAYOUT_SPACING,
      fitPadding: 48,
      fitMaxScale: 1.1,
      minScale: 0.15,
      maxScale: 2.5,
      duration: 200,
      zoom: true,
      pan: true,
      highlight: true,
      gestures,
    };
  }

  function syncUpdatedTree(instance: Markmap, doc: ParsedMindMapDocument, switchedDocument: boolean) {
    instance.setTree(doc.root);
    if (switchedDocument) {
      selectedNodeId.value = undefined;
      if (doc.recommendedFoldLevel !== undefined) instance.foldToLevel(doc.recommendedFoldLevel);
      else instance.expandAll();
      instance.fit();
      return;
    }
    if (selectedNodeId.value && !doc.indexById.has(selectedNodeId.value)) {
      selectedNodeId.value = undefined;
    }
  }

  function ensureInstance(doc: ParsedMindMapDocument) {
    const canvas = options.canvasEl.value;
    if (!mounted || !canvas || !options.active.value) return;
    const nextDocKey = options.documentKey.value;
    if (!markmap) {
      const instance = Markmap.create(new CanvasBackend(canvas), doc.root, buildViewOptions());
      markmap = instance;
      appliedRoot = doc.root;
      appliedDocKey = nextDocKey;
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
      hasRendered.value = true;
      return;
    }
    if (appliedRoot === doc.root) return;
    const switchedDocument = nextDocKey !== undefined && appliedDocKey !== nextDocKey;
    appliedRoot = doc.root;
    appliedDocKey = nextDocKey;
    syncUpdatedTree(markmap, doc, switchedDocument);
    hasRendered.value = true;
  }

  onMounted(() => {
    mounted = true;
    if (options.parsed.value) ensureInstance(options.parsed.value);
  });

  onBeforeUnmount(() => {
    mounted = false;
    appliedRoot = undefined;
    appliedDocKey = undefined;
    for (const unsubscribe of unsubscribers) unsubscribe();
    unsubscribers = [];
    markmap?.destroy();
    markmap = undefined;
  });

  watch(selectedNodeId, syncSelectionOverlay);

  watch(
    [options.parsed, options.active],
    ([nextParsed, isActive]) => {
      if (isActive && nextParsed) ensureInstance(nextParsed);
    },
    { flush: "post" },
  );

  watch(colorScheme, () => {
    markmap?.setOptions(buildViewOptions());
  });

  watch([layoutId, themeId], ([nextLayout, nextTheme]) => {
    writeMindMapViewPreferences({ layoutId: nextLayout, themeId: nextTheme });
    if (!markmap || !options.active.value) return;
    markmap.setOptions(buildViewOptions());
    markmap.fit();
  });

  function toggleOverviewDepth() {
    if (!markmap) return;
    if (foldedCount.value > 0) markmap.expandAll();
    else markmap.foldToLevel(options.parsed.value?.recommendedFoldLevel ?? 2);
    markmap.fit();
  }

  return {
    layoutId,
    themeId,
    colorScheme,
    selectedNodeId,
    selectedOverlay,
    zoomPercent,
    foldedCount,
    hasRendered,
    getRenderResult: () => markmap?.result,
    focusNode: (nodeId: string) => markmap?.focusNode(nodeId),
    zoomIn: () => markmap?.zoomIn(),
    zoomOut: () => markmap?.zoomOut(),
    fit: () => markmap?.fit(),
    setLayout: (next: MindMapLayoutId) => {
      layoutId.value = next;
    },
    setTheme: (next: MindMapThemeId) => {
      themeId.value = next;
    },
    handleKeydown,
    toggleOverviewDepth,
    dismissSelection: () => {
      selectedNodeId.value = undefined;
    },
  };
}
