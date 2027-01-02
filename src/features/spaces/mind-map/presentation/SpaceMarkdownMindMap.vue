<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, shallowRef, toRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { MarkdownCitations } from "../../../../shared/rich-content/markdown/renderer";
import { toast } from "../../../../shared/ui/toast";
import {
  buildParsedMindMapDocument,
  extractMindMapBranchBodyMarkdown,
  type ParsedMindMapDocument,
} from "../../model/mind-map/document";
import { exportMindMapToSvgFile } from "./mind-map-svg-export";
import SpaceMindMapHud from "./SpaceMindMapHud.vue";
import SpaceMindMapInspector from "./SpaceMindMapInspector.vue";
import { useMindMapView } from "./use-mind-map-view";

const props = defineProps<{
  title: string;
  active: boolean;
  /** Stable document identity; switching documents refits the camera and resets selection. */
  documentKey?: string | undefined;
  /** Cheap revision token; `readMarkdown()` is only invoked when active and this key or title changes. */
  revision: string | number;
  readMarkdown: () => string;
  citations: MarkdownCitations;
  resolvedWikiLinks?: ReadonlySet<string> | undefined;
}>();

const emit = defineEmits<{
  jumpToSection: [headingIndex?: number];
  openCitationIndex: [index: number];
  openWikiLink: [targetTitle: string];
  openSpaceNode: [nodeId: string];
}>();

const { t } = useI18n();
const containerEl = useTemplateRef<HTMLElement>("containerEl");
const canvasEl = useTemplateRef<HTMLCanvasElement>("canvasEl");
const isActive = toRef(props, "active");
const documentKey = toRef(props, "documentKey");

const parsed = shallowRef<ParsedMindMapDocument | undefined>(undefined);
const building = shallowRef(true);

let dirty = true;
let lastMarkdown = "";
let lastTitle = "";
let scheduledFrame: number | undefined;

function cancelScheduledBuild() {
  if (scheduledFrame !== undefined) {
    cancelAnimationFrame(scheduledFrame);
    scheduledFrame = undefined;
  }
}

function rebuildNow() {
  const markdown = props.readMarkdown();
  const title = props.title;
  dirty = false;
  if (parsed.value && markdown === lastMarkdown && title === lastTitle) {
    building.value = false;
    return;
  }
  lastMarkdown = markdown;
  lastTitle = title;
  parsed.value = buildParsedMindMapDocument(title, markdown);
  building.value = false;
}

/** Yields past the tab-switch paint so clicking Mind Map responds immediately even on long documents. */
function scheduleBuildAfterPaint() {
  cancelScheduledBuild();
  if (!dirty && parsed.value) {
    building.value = false;
    return;
  }
  building.value = true;
  scheduledFrame = requestAnimationFrame(() => {
    scheduledFrame = undefined;
    if (props.active) rebuildNow();
  });
}

function markDirty() {
  dirty = true;
  if (props.active) scheduleBuildAfterPaint();
}

watch([() => props.documentKey, () => props.revision, () => props.title], markDirty);

watch(
  isActive,
  (visible) => {
    if (!visible) {
      cancelScheduledBuild();
      return;
    }
    scheduleBuildAfterPaint();
    void nextTick(() => containerEl.value?.focus({ preventScroll: true }));
  },
  { immediate: true },
);

onBeforeUnmount(cancelScheduledBuild);

function jumpToNodeInDocument(nodeId: string) {
  const projection = parsed.value?.indexById.get(nodeId);
  emit("jumpToSection", projection?.nearestHeadingIndex);
}

const map = useMindMapView({
  canvasEl,
  parsed,
  documentKey,
  active: isActive,
  onOpenInDocument: jumpToNodeInDocument,
  onOpenSpaceNode: (nodeId) => emit("openSpaceNode", nodeId),
  onNodeInteracted: () => containerEl.value?.focus({ preventScroll: true }),
});

const inspectedNodeProjection = computed(() => {
  const projection = map.selectedNodeId.value
    ? parsed.value?.indexById.get(map.selectedNodeId.value)
    : undefined;
  return projection?.hasInspectorContent ? projection : undefined;
});

const inspectedBodyMarkdown = computed(() =>
  parsed.value && inspectedNodeProjection.value
    ? extractMindMapBranchBodyMarkdown(parsed.value, inspectedNodeProjection.value.node.id)
    : "",
);

async function exportSvg() {
  const result = map.getRenderResult();
  if (!result || !parsed.value) return;
  try {
    if (await exportMindMapToSvgFile(parsed.value.title, result, map.colorScheme.value)) {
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
        v-if="inspectedNodeProjection"
        :node-projection="inspectedNodeProjection"
        :body-markdown="inspectedBodyMarkdown"
        :citations="citations"
        :resolved-wiki-links="resolvedWikiLinks"
        @jump-to-section="jumpToNodeInDocument(inspectedNodeProjection.node.id)"
        @focus-node="map.focusNode(inspectedNodeProjection.node.id)"
        @open-citation-index="emit('openCitationIndex', $event)"
        @open-wiki-link="emit('openWikiLink', $event)"
        @open-space-node="emit('openSpaceNode', $event)"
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
