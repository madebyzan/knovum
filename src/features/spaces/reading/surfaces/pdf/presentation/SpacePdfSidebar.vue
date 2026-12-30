<script setup lang="ts">
import { Bookmark, LayoutGrid } from "@lucide/vue";
import { clamp } from "es-toolkit";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../../../shared/ui/UiTooltip.vue";
import type { SpaceNodeAnnotation } from "../../../../canvas/host/annotations/annotation-operations";
import type { PdfReaderSession } from "../pdf-editor-params";
import SpacePdfHighlights from "./SpacePdfHighlights.vue";
import SpacePdfThumbnails from "./SpacePdfThumbnails.vue";
import type { PdfProvenanceLink } from "./use-pdf-source-links";

const DEFAULT_SIDEBAR_WIDTH = 176;
const MIN_SIDEBAR_WIDTH = 140;
const MAX_SIDEBAR_WIDTH = 280;

const props = withDefaults(
  defineProps<{
    active?: boolean;
    session?: PdfReaderSession | undefined;
    pageCount: number;
    currentPage: number;
    annotations: readonly SpaceNodeAnnotation[];
    activeAnnotationId?: string | undefined;
    links: readonly PdfProvenanceLink[];
    highlightedPages: ReadonlySet<number>;
  }>(),
  { active: true },
);

const activeTab = defineModel<"thumbnails" | "highlights">("activeTab", {
  default: "thumbnails",
});

const emit = defineEmits<{
  goToPage: [page: number];
  jumpAnnotation: [annotation: SpaceNodeAnnotation];
  saveBody: [annotationId: string, body: string];
  promoteAnnotation: [annotation: SpaceNodeAnnotation];
  removeAnnotation: [annotationId: string];
  jumpLink: [link: PdfProvenanceLink];
  revealCanvas: [targetNodeId: string];
}>();

const { t } = useI18n();
const totalNotes = computed(() => props.annotations.length + props.links.length);
const width = shallowRef(DEFAULT_SIDEBAR_WIDTH);
const dragging = shallowRef(false);
let dragStartX = 0;
let dragStartWidth = DEFAULT_SIDEBAR_WIDTH;

function beginResize(event: PointerEvent) {
  if (event.button !== 0) return;
  event.preventDefault();
  dragging.value = true;
  dragStartX = event.clientX;
  dragStartWidth = width.value;
  (event.currentTarget as HTMLElement | null)?.setPointerCapture(event.pointerId);
}

function moveResize(event: PointerEvent) {
  if (!dragging.value) return;
  width.value = clamp(
    Math.round(dragStartWidth + (event.clientX - dragStartX)),
    MIN_SIDEBAR_WIDTH,
    MAX_SIDEBAR_WIDTH,
  );
}

function endResize(event: PointerEvent) {
  if (!dragging.value) return;
  dragging.value = false;
  const target = event.currentTarget as HTMLElement | null;
  if (target?.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
}
</script>

<template>
  <aside
    data-reader-ignore-selection
    class="relative flex min-h-0 max-w-[42%] shrink-0 flex-col border-r border-stroke-divider bg-surface-panel/90 select-none"
    :style="{ width: `${width}px` }"
  >
    <div class="grid shrink-0 grid-cols-2 gap-0.5 border-b border-stroke-divider p-1">
      <UiTooltip :text="t('spaces.inspector.reader.thumbnails')" side="bottom">
        <button
          type="button"
          :aria-label="t('spaces.inspector.reader.thumbnails')"
          class="inline-flex h-7 items-center justify-center gap-1 rounded-sm text-caption-sm transition-colors"
          :class="
            activeTab === 'thumbnails'
              ? 'bg-surface-raised font-medium text-fg-primary shadow-2xs'
              : 'text-fg-secondary hover:bg-surface-control-hover'
          "
          @click="activeTab = 'thumbnails'"
        >
          <LayoutGrid class="size-3.5" />
        </button>
      </UiTooltip>
      <UiTooltip :text="t('spaces.inspector.reader.annotations')" side="bottom">
        <button
          type="button"
          :aria-label="t('spaces.inspector.reader.annotations')"
          class="inline-flex h-7 items-center justify-center gap-1 rounded-sm text-caption-sm transition-colors"
          :class="
            activeTab === 'highlights'
              ? 'bg-surface-raised font-medium text-fg-primary shadow-2xs'
              : 'text-fg-secondary hover:bg-surface-control-hover'
          "
          @click="activeTab = 'highlights'"
        >
          <Bookmark class="size-3.5" />
          <span v-if="totalNotes" class="text-[10px] tabular-nums">{{ totalNotes }}</span>
        </button>
      </UiTooltip>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <SpacePdfThumbnails
        v-if="activeTab === 'thumbnails'"
        :active="active"
        :session="session"
        :page-count="pageCount"
        :current-page="currentPage"
        :highlighted-pages="highlightedPages"
        @select="emit('goToPage', $event)"
      />
      <SpacePdfHighlights
        v-else
        :annotations="annotations"
        :active-annotation-id="activeAnnotationId"
        :links="links"
        :current-page="currentPage"
        @jump-annotation="emit('jumpAnnotation', $event)"
        @save-body="(id, body) => emit('saveBody', id, body)"
        @promote-annotation="emit('promoteAnnotation', $event)"
        @remove-annotation="emit('removeAnnotation', $event)"
        @jump-page="emit('jumpLink', $event)"
        @reveal-canvas="emit('revealCanvas', $event)"
      />
    </div>
    <div
      role="separator"
      aria-orientation="vertical"
      :aria-valuenow="width"
      :aria-valuemin="MIN_SIDEBAR_WIDTH"
      :aria-valuemax="MAX_SIDEBAR_WIDTH"
      class="group absolute inset-y-0 -right-1 z-20 w-2 cursor-col-resize touch-none"
      @pointerdown="beginResize"
      @pointermove="moveResize"
      @pointerup="endResize"
      @pointercancel="endResize"
      @lostpointercapture="endResize"
    >
      <span
        class="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors"
        :class="dragging ? 'bg-surface-accent' : 'bg-transparent group-hover:bg-surface-accent/60'"
      />
    </div>
  </aside>
</template>
