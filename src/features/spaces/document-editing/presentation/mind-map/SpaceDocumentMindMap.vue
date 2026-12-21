<script setup lang="ts">
import type { Editor } from "@tiptap/vue-3";
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { MarkdownCitations } from "../../../../../shared/rich-content/markdown/renderer";
import { cleanSerializedMarkdown } from "../../../assets/markdown-document";
import { unescapeCitationMarkers } from "../../../model/knowledge/citation-markers";
import { findGroundedCitation } from "../../../model/knowledge/grounded-citation";
import type { GroundedCitation } from "../../../model/knowledge/schema/grounded-citation";
import {
  buildParsedMarkmapDocument,
  extractMarkmapBranchBodyMarkdown,
  extractMarkmapSubtreeMarkdown,
  type ParsedMarkmapDocument,
} from "../../../model/mind-map/markmap-document";
import { useSpaceStore } from "../../../session/space-store";
import { exportMarkmapToSvgFile, extractMarkmapBranchToCanvas } from "./mind-map-document-actions";
import SpaceMindMapHud from "./SpaceMindMapHud.vue";
import SpaceMindMapInspector from "./SpaceMindMapInspector.vue";
import { useDocumentMarkmap } from "./use-document-markmap";

const props = defineProps<{
  editor: Editor | undefined;
  title: string;
  nodeId: string;
  groundedCitations: readonly GroundedCitation[];
}>();

const emit = defineEmits<{
  switchToDocument: [headingIndex?: number];
  openCitation: [citation: GroundedCitation];
}>();

const store = useSpaceStore();
const { t } = useI18n();
const canvasEl = useTemplateRef<HTMLCanvasElement>("canvasEl");
const revision = shallowRef(0);
const extracting = shallowRef(false);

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

const parsed = computed<ParsedMarkmapDocument>(() => {
  void revision.value;
  return buildParsedMarkmapDocument(props.title, readLiveMarkdown());
});

const citationMap = computed<MarkdownCitations>(() => {
  if (!props.groundedCitations.length) return "preview";
  return new Map(props.groundedCitations.map((item) => [item.index, item.state === "current"]));
});

function jumpToNodeInDocument(nodeId: string) {
  const entry = parsed.value.indexById.get(nodeId);
  emit("switchToDocument", entry?.headingIndex);
}

const map = useDocumentMarkmap({
  canvasEl,
  parsed,
  onOpenInDocument: jumpToNodeInDocument,
});

const selectedEntry = computed(() =>
  map.selectedNodeId.value ? parsed.value.indexById.get(map.selectedNodeId.value) : undefined,
);

const selectedBodyMarkdown = computed(() =>
  selectedEntry.value ? extractMarkmapBranchBodyMarkdown(parsed.value, selectedEntry.value.node.id) : "",
);

function handleCitationClick(index: number) {
  const citation = findGroundedCitation(props.groundedCitations, index);
  if (citation) emit("openCitation", citation);
}

function handleViewportKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    map.dismissSelection();
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key === "0") {
    event.preventDefault();
    map.fit();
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
  const result = map.getResult();
  if (!result) return;
  try {
    if (await exportMarkmapToSvgFile(parsed.value.title, result, map.colorScheme.value)) {
      toast.success(t("spaces.importExport.export.completed"));
    }
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}
</script>

<template>
  <div
    tabindex="0"
    data-testid="document-mind-map"
    class="mind-map-surface relative flex min-h-0 flex-1 overflow-hidden bg-surface-canvas outline-none select-none"
    @keydown="handleViewportKeydown"
  >
    <canvas
      ref="canvasEl"
      data-testid="markmap-canvas"
      class="absolute inset-0 block size-full cursor-grab active:cursor-grabbing"
    />

    <div
      v-if="map.selectedOverlay.value"
      aria-hidden="true"
      class="pointer-events-none absolute z-10 rounded-lg border-[1.5px] border-stroke-focus bg-surface-accent-subtle/15"
      :style="{
        left: `${map.selectedOverlay.value.x}px`,
        top: `${map.selectedOverlay.value.y}px`,
        width: `${map.selectedOverlay.value.width}px`,
        height: `${map.selectedOverlay.value.height}px`,
      }"
    />

    <SpaceMindMapInspector
      v-if="selectedEntry"
      :entry="selectedEntry"
      :body-markdown="selectedBodyMarkdown"
      :citations="citationMap"
      :extracting="extracting"
      @open-in-document="jumpToNodeInDocument(selectedEntry.node.id)"
      @extract-to-canvas="void extractSelectedBranch()"
      @focus-node="map.focusNode(selectedEntry.node.id)"
      @cite="handleCitationClick"
      @dismiss="map.dismissSelection()"
    />

    <SpaceMindMapHud
      :layout-id="map.layoutId.value"
      :theme-id="map.themeId.value"
      :zoom-percent="map.zoomPercent.value"
      :has-folded-nodes="map.foldedCount.value > 0"
      @select-layout="map.setLayout"
      @select-theme="map.setTheme"
      @toggle-overview-depth="map.toggleOverviewDepth()"
      @zoom-out="map.zoomOut()"
      @zoom-in="map.zoomIn()"
      @fit-view="map.fit()"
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
