<script setup lang="ts">
import { computed, useTemplateRef } from "vue";

import type { InkStroke } from "../../../../../../shared/contracts/generated/spaces/InkStroke";
import UiScrollEdgeFade from "../../../../../../shared/ui/UiScrollEdgeFade.vue";
import type { KnowledgeLocation } from "../../../../model/knowledge/schema/chunk";
import type { PdfNormalizedRect } from "../../../../model/reading/pdf-rect-geometry";
import {
  extractReaderRangeText,
  resolvePdfRangeLocation,
} from "../../../../model/reading/reader-location-resolvers";
import type { PdfAnnotationTool } from "../pdf-editor-params";
import { usePdfAreaSelect } from "./use-pdf-area-select";
import { usePdfInkDraw } from "./use-pdf-ink-draw";

const props = defineProps<{
  areaMode: boolean;
  markupOpen: boolean;
  markupTool: PdfAnnotationTool;
  inkColor: string;
  inkWidth: number;
  currentPage: number;
}>();

const emit = defineEmits<{
  areaCapture: [page: number, rect: PdfNormalizedRect];
  areaAnnotate: [page: number, rect: PdfNormalizedRect];
  inkComplete: [page: number, strokes: InkStroke[]];
  textAnnotate: [location: KnowledgeLocation, quote: string];
}>();

const container = useTemplateRef<HTMLDivElement>("container");
const viewer = useTemplateRef<HTMLDivElement>("viewer");
const activeArea = computed(() => props.areaMode || (props.markupOpen && props.markupTool === "area"));
const activeInk = computed(() => props.markupOpen && props.markupTool === "ink");

const areaSelect = usePdfAreaSelect(container, activeArea, (page, rect) => {
  const isMarkupArea = props.markupOpen && props.markupTool === "area";
  if (isMarkupArea) emit("areaAnnotate", page, rect);
  else emit("areaCapture", page, rect);
});
const inkDraw = usePdfInkDraw({
  containerRef: container,
  inkMode: activeInk,
  getColor: () => props.inkColor,
  getStrokeWidth: () => props.inkWidth,
  onComplete: (page, strokes) => emit("inkComplete", page, strokes),
});

function onMouseDown(event: MouseEvent) {
  if (activeInk.value) inkDraw.onMouseDown(event);
  else areaSelect.onMouseDown(event);
}

function onMouseUp() {
  if (!props.markupOpen || (props.markupTool !== "highlight" && props.markupTool !== "comment")) return;
  const sel = globalThis.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (!viewer.value?.contains(range.commonAncestorContainer)) return;
  const quote = extractReaderRangeText(range);
  if (!quote) return;
  const location = resolvePdfRangeLocation(range, props.currentPage);
  sel.removeAllRanges();
  emit("textAnnotate", location, quote);
}

defineExpose({ container, viewer });
</script>

<template>
  <div
    class="relative min-h-0 min-w-0 flex-1"
    :data-reader-ignore-selection="markupOpen || areaMode ? '' : undefined"
  >
    <div
      ref="container"
      class="pdf-reader absolute inset-0 overflow-auto bg-surface-muted"
      :class="[activeArea && 'area-capture-active', activeInk && 'ink-draw-active']"
      @mousedown="onMouseDown"
      @mouseup="onMouseUp"
    >
      <div ref="viewer" class="pdfViewer" />
    </div>
    <UiScrollEdgeFade surface="muted" top-class="h-5" bottom-class="h-8" />
    <div
      v-if="areaSelect.marquee.value"
      class="pointer-events-none absolute z-30 rounded-[2px] border-[1.5px] border-surface-accent bg-surface-accent/12"
      :style="{
        left: `${areaSelect.marquee.value.left}px`,
        top: `${areaSelect.marquee.value.top}px`,
        width: `${areaSelect.marquee.value.width}px`,
        height: `${areaSelect.marquee.value.height}px`,
      }"
    />
  </div>
</template>

<style scoped src="./pdf-editor.css"></style>
