<script setup lang="ts">
import { combineGestures, defaultGestures, Markmap, type Gestures, type ViewOptions } from "@markmap/view";
import type { Editor } from "@tiptap/vue-3";
import { useMutationObserver, useResizeObserver } from "@vueuse/core";
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import { cleanSerializedMarkdown } from "../../../assets/markdown-document";
import { unescapeCitationMarkers } from "../../../model/knowledge/citation-markers";
import {
  buildParsedMarkmapDocument,
  extractMarkmapSubtreeMarkdown,
  type ParsedMarkmapDocument,
} from "../../../model/mind-map/markmap-document";
import {
  MARKMAP_LAYOUT_ORDER,
  MARKMAP_THEME_ORDER,
  resolveKnovumMarkmapLayout,
  resolveKnovumMarkmapTheme,
  type KnovumMarkmapLayoutId,
  type KnovumMarkmapThemeId,
} from "../../../model/mind-map/markmap-theme";
import { useSpaceStore } from "../../../session/space-store";
import { exportMarkmapToSvgFile, extractMarkmapBranchToCanvas } from "./mind-map-document-actions";
import SpaceMindMapBranchBar from "./SpaceMindMapBranchBar.vue";
import SpaceMindMapHud from "./SpaceMindMapHud.vue";

const props = defineProps<{
  editor: Editor | undefined;
  title: string;
  nodeId: string;
}>();

const emit = defineEmits<{
  switchToDocument: [headingIndex?: number];
}>();

const store = useSpaceStore();
const { t } = useI18n();
const containerEl = useTemplateRef<HTMLElement>("containerEl");
const svgEl = useTemplateRef<SVGSVGElement>("svgEl");

const revision = shallowRef(0);
const layoutId = shallowRef<KnovumMarkmapLayoutId>("two-sided");
const themeId = shallowRef<KnovumMarkmapThemeId>("classic");
const colorScheme = shallowRef<"light" | "dark">(readDocumentColorScheme());
const selectedNodeId = shallowRef<string | undefined>(undefined);
const zoomPercent = shallowRef(100);
const foldedCount = shallowRef(0);
const extracting = shallowRef(false);

let markmap: Markmap | undefined;
let unsubscribers: Array<() => void> = [];

function readDocumentColorScheme(): "light" | "dark" {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function bumpRevision() {
  revision.value += 1;
}

function readLiveMarkdown(): string {
  if (!props.editor || props.editor.isDestroyed) return "";
  return cleanSerializedMarkdown(unescapeCitationMarkers(props.editor.getMarkdown()));
}

watch(
  () => props.editor,
  (instance, _previous, onCleanup) => {
    if (!instance) return;
    instance.on("update", bumpRevision);
    onCleanup(() => instance.off("update", bumpRevision));
  },
  { immediate: true },
);

useMutationObserver(
  () => document.documentElement,
  () => {
    const next = readDocumentColorScheme();
    if (next !== colorScheme.value) colorScheme.value = next;
  },
  { attributes: true, attributeFilter: ["data-theme"] },
);

const parsed = computed<ParsedMarkmapDocument>(() => {
  void revision.value;
  return buildParsedMarkmapDocument(props.title, readLiveMarkdown());
});

const selectedEntry = computed(() =>
  selectedNodeId.value ? parsed.value.indexById.get(selectedNodeId.value) : undefined,
);

function jumpToNodeInDocument(nodeId: string) {
  const entry = parsed.value.indexById.get(nodeId);
  emit("switchToDocument", entry?.headingIndex);
}

function createKnovumSelectionGesture(): Gestures {
  return (instance) => {
    const element = instance.element;
    const handleClick = (event: Event) => {
      if (event.defaultPrevented) return;
      const mouse = event as MouseEvent;
      const target = instance.hitAt(...instance.layoutPoint(mouse.clientX, mouse.clientY));
      if (!target) {
        selectedNodeId.value = undefined;
        instance.closeNotes();
        return;
      }
      if (target.kind === "node") {
        selectedNodeId.value = target.nodeId;
      }
    };
    const handleDoubleClick = (event: Event) => {
      const mouse = event as MouseEvent;
      const target = instance.hitAt(...instance.layoutPoint(mouse.clientX, mouse.clientY));
      if (target?.kind !== "node") return;
      event.preventDefault();
      const entry = parsed.value.indexById.get(target.nodeId);
      if (entry?.headingIndex !== undefined || entry?.isRoot) {
        jumpToNodeInDocument(target.nodeId);
      } else {
        instance.toggle(target.nodeId);
      }
    };
    element.addEventListener("click", handleClick);
    element.addEventListener("dblclick", handleDoubleClick);
    return () => {
      element.removeEventListener("click", handleClick);
      element.removeEventListener("dblclick", handleDoubleClick);
    };
  };
}

function buildViewOptions(): ViewOptions {
  const foldLevel = parsed.value.recommendedFoldLevel;
  return {
    theme: resolveKnovumMarkmapTheme(themeId.value),
    layout: resolveKnovumMarkmapLayout(layoutId.value),
    colorScheme: colorScheme.value,
    ...(foldLevel === undefined ? {} : { foldLevel }),
    wrapWidth: 280,
    levelGap: 68,
    siblingGap: 14,
    fitPadding: 48,
    fitMaxScale: 1.15,
    minScale: 0.2,
    maxScale: 2.5,
    duration: 240,
    zoom: true,
    pan: true,
    highlight: true,
    gestures: combineGestures(defaultGestures, createKnovumSelectionGesture()),
  };
}

onMounted(() => {
  const svg = svgEl.value;
  if (!svg) return;
  const instance = Markmap.create(svg, parsed.value.root, buildViewOptions());
  markmap = instance;
  foldedCount.value = instance.foldedIds.size;
  zoomPercent.value = Math.round(instance.transform.k * 100);
  unsubscribers = [
    instance.on("zoom", (transform) => {
      zoomPercent.value = Math.round(transform.k * 100);
    }),
    instance.on("fold", (folded) => {
      foldedCount.value = folded.size;
    }),
  ];
  instance.fit();
});

onBeforeUnmount(() => {
  for (const unsubscribe of unsubscribers) unsubscribe();
  unsubscribers = [];
  markmap?.destroy();
  markmap = undefined;
});

useResizeObserver(containerEl, () => {
  markmap?.fit();
});

watch(parsed, (nextParsed) => {
  if (!markmap) return;
  markmap.setTree(nextParsed.root);
  if (selectedNodeId.value && !nextParsed.indexById.has(selectedNodeId.value)) {
    selectedNodeId.value = undefined;
  }
});

watch([layoutId, themeId, colorScheme], () => {
  if (!markmap) return;
  markmap.setOptions(buildViewOptions());
  markmap.fit();
});

function cycleLayout() {
  const index = MARKMAP_LAYOUT_ORDER.indexOf(layoutId.value);
  layoutId.value = MARKMAP_LAYOUT_ORDER[(index + 1) % MARKMAP_LAYOUT_ORDER.length]!;
}

function cycleTheme() {
  const index = MARKMAP_THEME_ORDER.indexOf(themeId.value);
  themeId.value = MARKMAP_THEME_ORDER[(index + 1) % MARKMAP_THEME_ORDER.length]!;
}

function toggleOverviewDepth() {
  if (!markmap) return;
  if (foldedCount.value > 0) markmap.expandAll();
  else markmap.foldToLevel(2);
  markmap.fit();
}

function handleViewportKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    selectedNodeId.value = undefined;
    markmap?.closeNotes();
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key === "0") {
    event.preventDefault();
    markmap?.fit();
  }
}

async function extractSelectedBranch() {
  const entry = selectedEntry.value;
  if (!entry || entry.isRoot || extracting.value) return;
  const subtree = extractMarkmapSubtreeMarkdown(parsed.value, entry.node.id);
  if (!subtree) return;
  extracting.value = true;
  try {
    if (await extractMarkmapBranchToCanvas(store, props.nodeId, subtree)) {
      toast.success(t("spaces.mindMap.feedback.extractedBranch", { title: subtree.title }));
    }
  } catch (caught) {
    toast.error(t("spaces.mindMap.feedback.extractFailed"), { description: getErrorMessage(caught) });
  } finally {
    extracting.value = false;
  }
}

async function exportSvg() {
  const result = markmap?.result;
  if (!result) return;
  try {
    if (await exportMarkmapToSvgFile(parsed.value.title, result, colorScheme.value)) {
      toast.success(t("spaces.importExport.export.completed"));
    }
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}
</script>

<template>
  <div
    ref="containerEl"
    tabindex="0"
    data-testid="document-mind-map"
    class="mind-map-surface relative flex min-h-0 flex-1 overflow-hidden bg-surface-canvas outline-none select-none"
    @keydown="handleViewportKeydown"
  >
    <svg ref="svgEl" data-testid="markmap-svg" class="block size-full cursor-grab active:cursor-grabbing" />

    <SpaceMindMapBranchBar
      v-if="selectedEntry"
      :entry="selectedEntry"
      :extracting="extracting"
      @open-notes="void markmap?.openNotes(selectedEntry.node.id)"
      @open-in-document="jumpToNodeInDocument(selectedEntry.node.id)"
      @extract-to-canvas="void extractSelectedBranch()"
      @focus-node="markmap?.focusNode(selectedEntry.node.id)"
      @dismiss="
        selectedNodeId = undefined;
        markmap?.closeNotes();
      "
    />

    <SpaceMindMapHud
      :layout-id="layoutId"
      :theme-id="themeId"
      :zoom-percent="zoomPercent"
      :has-folded-nodes="foldedCount > 0"
      @cycle-layout="cycleLayout"
      @cycle-theme="cycleTheme"
      @toggle-overview-depth="toggleOverviewDepth"
      @zoom-out="markmap?.zoomOut()"
      @zoom-in="markmap?.zoomIn()"
      @fit-view="markmap?.fit()"
      @export-svg="void exportSvg()"
    />
  </div>
</template>

<style scoped>
.mind-map-surface {
  background-image: radial-gradient(var(--color-stroke-default) 1px, transparent 1px);
  background-size: 20px 20px;
}
</style>
