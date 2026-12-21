<script setup lang="ts">
import type { Editor } from "@tiptap/vue-3";
import { computed, onBeforeUnmount, shallowRef, toRef, useTemplateRef, watch } from "vue";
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
  active: boolean;
  groundedCitations: readonly GroundedCitation[];
}>();

const emit = defineEmits<{
  switchToDocument: [headingIndex?: number];
  openCitation: [citation: GroundedCitation];
}>();

const store = useSpaceStore();
const { t } = useI18n();
const containerEl = useTemplateRef<HTMLElement>("containerEl");
const canvasEl = useTemplateRef<HTMLCanvasElement>("canvasEl");
const isActive = toRef(props, "active");

const parsed = shallowRef<ParsedMarkmapDocument | undefined>(undefined);
const building = shallowRef(true);
const extracting = shallowRef(false);

let dirty = true;
let lastMarkdown = "";
let lastTitle = "";
let scheduledFrame: number | undefined;
let scheduledTimer: ReturnType<typeof setTimeout> | undefined;

function cancelScheduledBuild() {
  if (scheduledFrame !== undefined) {
    cancelAnimationFrame(scheduledFrame);
    scheduledFrame = undefined;
  }
  if (scheduledTimer !== undefined) {
    clearTimeout(scheduledTimer);
    scheduledTimer = undefined;
  }
}

function readLiveMarkdown(): string {
  if (!props.editor || props.editor.isDestroyed) return "";
  return cleanSerializedMarkdown(unescapeCitationMarkers(props.editor.getMarkdown()));
}

function rebuildNow() {
  const markdown = readLiveMarkdown();
  const title = props.title;
  dirty = false;
  if (parsed.value && markdown === lastMarkdown && title === lastTitle) {
    building.value = false;
    return;
  }
  lastMarkdown = markdown;
  lastTitle = title;
  parsed.value = buildParsedMarkmapDocument(title, markdown);
  building.value = false;
}

/** Yields past the tab-switch paint so clicking Mind Map responds in < 8ms even on long documents. */
function scheduleBuildAfterPaint() {
  cancelScheduledBuild();
  if (!dirty && parsed.value) {
    building.value = false;
    return;
  }
  building.value = true;
  scheduledFrame = requestAnimationFrame(() => {
    scheduledFrame = undefined;
    scheduledTimer = setTimeout(() => {
      scheduledTimer = undefined;
      if (props.active) rebuildNow();
    }, 0);
  });
}

function markDirty() {
  dirty = true;
  if (props.active) scheduleBuildAfterPaint();
}

watch(
  () => props.editor,
  (instance, _previous, onCleanup) => {
    if (!instance) return;
    instance.on("update", markDirty);
    onCleanup(() => instance.off("update", markDirty));
  },
  { immediate: true },
);

watch(() => props.title, markDirty);

watch(
  isActive,
  (visible) => {
    if (visible) scheduleBuildAfterPaint();
    else cancelScheduledBuild();
  },
  { immediate: true },
);

onBeforeUnmount(cancelScheduledBuild);

const citationMap = computed<MarkdownCitations>(() => {
  if (!props.groundedCitations.length) return "preview";
  return new Map(props.groundedCitations.map((item) => [item.index, item.state === "current"]));
});

function jumpToNodeInDocument(nodeId: string) {
  const entry = parsed.value?.indexById.get(nodeId);
  emit("switchToDocument", entry?.headingIndex);
}

const map = useDocumentMarkmap({
  canvasEl,
  parsed,
  active: isActive,
  onOpenInDocument: jumpToNodeInDocument,
  onNodeInteracted: () => containerEl.value?.focus({ preventScroll: true }),
});

const selectedEntry = computed(() =>
  map.selectedNodeId.value ? parsed.value?.indexById.get(map.selectedNodeId.value) : undefined,
);

const selectedBodyMarkdown = computed(() =>
  parsed.value && selectedEntry.value
    ? extractMarkmapBranchBodyMarkdown(parsed.value, selectedEntry.value.node.id)
    : "",
);

function handleCitationClick(index: number) {
  const citation = findGroundedCitation(props.groundedCitations, index);
  if (citation) emit("openCitation", citation);
}

async function extractSelectedBranch() {
  const doc = parsed.value;
  const entry = selectedEntry.value;
  if (!doc || !entry || entry.isRoot || extracting.value) return;
  const subtree = extractMarkmapSubtreeMarkdown(doc, entry.node.id);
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
  if (!result || !parsed.value) return;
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
    ref="containerEl"
    tabindex="0"
    data-testid="document-mind-map"
    class="mind-map-surface relative flex min-h-0 flex-1 overflow-hidden bg-surface-canvas outline-none select-none"
    @keydown="map.handleKeydown"
  >
    <div
      class="absolute inset-0 transition-opacity duration-150 ease-standard"
      :class="map.hasRendered.value ? (building ? 'opacity-65' : 'opacity-100') : 'opacity-0'"
    >
      <canvas
        ref="canvasEl"
        data-testid="markmap-canvas"
        class="block size-full cursor-grab active:cursor-grabbing"
      />
    </div>

    <div
      v-if="building && !map.hasRendered.value"
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 flex items-center justify-center"
    >
      <div class="flex items-center gap-6 opacity-60">
        <div class="flex flex-col gap-3">
          <div class="h-3.5 w-32 animate-pulse rounded-full bg-surface-control" />
          <div class="h-3.5 w-24 animate-pulse rounded-full bg-surface-control" />
        </div>
        <div class="h-5 w-40 animate-pulse rounded-md bg-surface-control" />
        <div class="flex flex-col gap-3">
          <div class="h-3.5 w-28 animate-pulse rounded-full bg-surface-control" />
          <div class="h-3.5 w-36 animate-pulse rounded-full bg-surface-control" />
        </div>
      </div>
    </div>

    <div
      v-if="map.selectedOverlay.value && !building"
      aria-hidden="true"
      class="pointer-events-none absolute z-10 rounded-lg border-[1.5px] border-stroke-focus bg-surface-accent-subtle/15"
      :style="{
        left: `${map.selectedOverlay.value.x}px`,
        top: `${map.selectedOverlay.value.y}px`,
        width: `${map.selectedOverlay.value.width}px`,
        height: `${map.selectedOverlay.value.height}px`,
      }"
    />

    <Transition
      enter-active-class="transition-[opacity,transform] duration-150 ease-standard"
      enter-from-class="opacity-0 translate-y-1"
      leave-active-class="transition-[opacity,transform] duration-100 ease-standard"
      leave-to-class="opacity-0 translate-y-1"
    >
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
    </Transition>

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
