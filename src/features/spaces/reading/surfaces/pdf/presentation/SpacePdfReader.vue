<script setup lang="ts">
import { watchDebounced } from "@vueuse/core";
import { computed, inject, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiFindBar from "../../../../../../shared/ui/UiFindBar.vue";
import UiOutlineRail from "../../../../../../shared/ui/UiOutlineRail.vue";
import { sanitizeCitationLinkElements } from "../../../../model/knowledge/citation-trigger";
import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import type { ReaderViewState } from "../../../../model/reading/reader-navigation-snapshot";
import { revealSpaceNode } from "../../../../session/canvas/selection-actions";
import { useSpaceStore } from "../../../../session/space-store";
import { READER_VIEW_STATE_BRIDGE_KEY } from "../../../presentation/reader-view-state-bridge";
import { pdfBookmarksToOutlineItems, resolveActivePdfBookmarkId } from "../pdf-outline";
import { createPdfReaderShortcutHandler } from "../pdf-reader-shortcuts";
import SpacePdfCanvasViewport from "./SpacePdfCanvasViewport.vue";
import SpacePdfMarkupBar from "./SpacePdfMarkupBar.vue";
import SpacePdfOcrDrawer from "./SpacePdfOcrDrawer.vue";
import SpacePdfSidebar from "./SpacePdfSidebar.vue";
import SpacePdfToolbar from "./SpacePdfToolbar.vue";
import { usePdfMarkup } from "./use-pdf-markup";
import { usePdfReaderAnnotations } from "./use-pdf-reader-annotations";
import { usePdfReaderLifecycle } from "./use-pdf-reader-lifecycle";

const props = withDefaults(
  defineProps<{
    node?: SpaceCanvasNode | undefined;
    path: string;
    page?: number | undefined;
    locateNonce?: number | undefined;
    passage?: string | undefined;
    viewState?: ReaderViewState | undefined;
    recognizedPages?: ReadonlyMap<number, readonly string[]> | undefined;
    active?: boolean;
  }>(),
  { active: true },
);
const emit = defineEmits<{ pageChange: [page: number] }>();

const { t } = useI18n();
const store = useSpaceStore();
const viewStateBridge = inject(READER_VIEW_STATE_BRIDGE_KEY, undefined);
const canvasViewport = useTemplateRef<InstanceType<typeof SpacePdfCanvasViewport>>("canvasViewport");
const container = computed(() => canvasViewport.value?.container ?? null);
const viewer = computed(() => canvasViewport.value?.viewer ?? null);
const sidebarOpen = shallowRef(false);
const sidebarTab = shallowRef<"thumbnails" | "highlights">("thumbnails");
const selectedOutlineId = shallowRef<string>();
const areaMode = shallowRef(false);
const findOpen = shallowRef(false);
const findQuery = ref("");
const markup = usePdfMarkup();
const firstPageReady = shallowRef(false);

const lifecycle = usePdfReaderLifecycle({
  container,
  viewer,
  getActive: () => props.active,
  getNode: () => props.node,
  getPath: () => props.path,
  getInitialPage: () => props.page,
  getLocateNonce: () => props.locateNonce,
  getPassage: () => props.passage,
  getViewState: () => (props.viewState?.kind === "pdf" ? props.viewState : undefined),
  onPageChange: (page) => emit("pageChange", page),
  onPageRendered(page) {
    firstPageReady.value = true;
    pdfAnnotations.syncPage(page);
  },
  onAnnotationLayerRendered(page) {
    const pageElement = viewer.value?.querySelector<HTMLElement>(`.page[data-page-number="${page}"]`);
    sanitizeCitationLinkElements(pageElement ?? null);
  },
});

const showLoadingSkeleton = computed(
  () => !lifecycle.failure.value && !firstPageReady.value && lifecycle.pageCount.value === 0,
);

watch(
  () => props.path,
  () => {
    firstPageReady.value = false;
  },
);

const unregisterCapture = viewStateBridge?.registerCapture(() => lifecycle.session.value?.captureViewState());
onBeforeUnmount(() => unregisterCapture?.());

const pdfAnnotations = usePdfReaderAnnotations({
  viewer,
  getNode: () => props.node,
  getPassage: () => props.passage,
  session: lifecycle.session,
  markup,
  sidebarOpen,
  sidebarTab,
});
const onKeyDown = createPdfReaderShortcutHandler({
  session: lifecycle.session,
  areaMode,
  findOpen,
  markupOpen: markup.open,
  markupTool: markup.tool,
  selectMarkupTool: markup.selectTool,
  toggleMarkup: markup.toggle,
});

const pageRecognizedPassages = computed(() => props.recognizedPages?.get(lifecycle.currentPage.value) ?? []);
const outlineItems = computed(() => pdfBookmarksToOutlineItems(lifecycle.outlineBookmarks.value));
const activeOutlineId = computed(
  () =>
    selectedOutlineId.value ??
    resolveActivePdfBookmarkId(lifecycle.outlineBookmarks.value, lifecycle.currentPage.value),
);

function selectOutlineItem(id: string) {
  const target = lifecycle.outlineBookmarks.value[Number(id)];
  if (!target) return;
  selectedOutlineId.value = id;
  lifecycle.session.value?.goToPage(target.page);
}
function toggleArea() {
  areaMode.value = !areaMode.value;
  if (areaMode.value && markup.open.value) markup.toggle();
}
function toggleMarkup() {
  if (!markup.open.value) areaMode.value = false;
  markup.toggle();
}
function toggleFind() {
  findOpen.value = !findOpen.value;
  if (findOpen.value) return;
  findQuery.value = "";
  lifecycle.session.value?.clearFind();
}

watch(lifecycle.session, () => {
  markup.reset();
  areaMode.value = false;
  findOpen.value = false;
  findQuery.value = "";
  pdfAnnotations.activeAnnotationId.value = undefined;
  selectedOutlineId.value = undefined;
});
watch(lifecycle.outlineBookmarks, () => {
  selectedOutlineId.value = undefined;
});
watch(lifecycle.currentPage, (page) => {
  if (!selectedOutlineId.value) return;
  const selected = lifecycle.outlineBookmarks.value[Number(selectedOutlineId.value)];
  if (!selected || selected.page !== page) selectedOutlineId.value = undefined;
});
watchDebounced(findQuery, (q) => findOpen.value && lifecycle.session.value?.find(q), { debounce: 120 });
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-surface-canvas outline-none" tabindex="-1" @keydown="onKeyDown">
    <SpacePdfToolbar
      :session="lifecycle.session.value"
      :sidebar-open="sidebarOpen"
      :find-open="findOpen"
      :area-mode="areaMode"
      :markup-open="markup.open.value"
      :can-markup="Boolean(node && store.activeSpaceId)"
      :annotation-count="pdfAnnotations.annotations.annotations.value.length"
      :current-page="lifecycle.currentPage.value"
      :page-count="lifecycle.pageCount.value"
      :scale-percent="lifecycle.scalePercent.value"
      :spread-mode="lifecycle.spreadMode.value"
      @toggle-sidebar="sidebarOpen = !sidebarOpen"
      @toggle-find="toggleFind"
      @toggle-area="toggleArea"
      @toggle-markup="toggleMarkup"
      @set-spread="lifecycle.setSpread"
    />
    <SpacePdfMarkupBar v-if="markup.open.value" :markup="markup" @done="toggleMarkup" />
    <UiFindBar
      v-if="findOpen"
      v-model="findQuery"
      :match-current="lifecycle.findMatches.value.current"
      :match-total="lifecycle.findMatches.value.total"
      @next="lifecycle.session.value?.find(findQuery, 'next')"
      @prev="lifecycle.session.value?.find(findQuery, 'prev')"
      @close="toggleFind"
    />
    <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <p v-if="lifecycle.failure.value" class="p-6 text-center text-caption text-fg-danger" role="alert">
        {{ lifecycle.failure.value }}
      </p>
      <div class="flex min-h-0 flex-1 overflow-hidden">
        <SpacePdfSidebar
          v-if="sidebarOpen && lifecycle.pageCount.value"
          v-model:active-tab="sidebarTab"
          :active="active"
          :session="lifecycle.session.value"
          :page-count="lifecycle.pageCount.value"
          :current-page="lifecycle.currentPage.value"
          :annotations="pdfAnnotations.annotations.annotations.value"
          :active-annotation-id="pdfAnnotations.activeAnnotationId.value"
          :links="pdfAnnotations.sourceLinks.links.value"
          :highlighted-pages="pdfAnnotations.highlightedPages.value"
          @go-to-page="lifecycle.session.value?.goToPage($event)"
          @jump-annotation="pdfAnnotations.jumpAnnotation"
          @save-body="(id, body) => void pdfAnnotations.annotations.updateAnnotation(id, { body })"
          @promote-annotation="void pdfAnnotations.annotations.promoteToCanvasNote($event)"
          @remove-annotation="void pdfAnnotations.annotations.removeAnnotation($event)"
          @jump-link="pdfAnnotations.jumpLink"
          @reveal-canvas="revealSpaceNode($event, 'focus')"
        />
        <div class="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <SpacePdfCanvasViewport
            ref="canvasViewport"
            class="transition-opacity duration-180 ease-out"
            :class="showLoadingSkeleton ? 'opacity-0' : 'opacity-100'"
            :area-mode="areaMode"
            :markup-open="markup.open.value"
            :markup-tool="markup.tool.value"
            :ink-color="markup.inkColor.value"
            :ink-width="markup.inkWidth.value"
            :current-page="lifecycle.currentPage.value"
            @area-capture="(page, rect) => ((areaMode = false), void lifecycle.captureArea(page, rect))"
            @area-annotate="(page, rect) => void pdfAnnotations.handleAreaAnnotate(page, rect)"
            @ink-complete="pdfAnnotations.handleInkComplete"
            @text-annotate="(loc, quote) => void pdfAnnotations.handleTextAnnotate(loc, quote)"
          />
          <Transition name="pdf-skeleton">
            <div
              v-if="showLoadingSkeleton"
              aria-hidden="true"
              class="pointer-events-none absolute inset-0 flex justify-center overflow-hidden px-6 pt-3"
            >
              <div
                class="flex h-[min(86%,760px)] w-full max-w-[680px] flex-col gap-3 rounded-xs bg-surface-raised p-8 shadow-xs ring-1 ring-stroke-divider/60"
              >
                <div class="h-5 w-2/5 animate-pulse rounded bg-surface-muted" />
                <div class="mt-2 h-3 w-full animate-pulse rounded bg-surface-muted/80" />
                <div class="h-3 w-11/12 animate-pulse rounded bg-surface-muted/80" />
                <div class="h-3 w-4/5 animate-pulse rounded bg-surface-muted/80" />
                <div class="mt-4 h-3 w-full animate-pulse rounded bg-surface-muted/70" />
                <div class="h-3 w-5/6 animate-pulse rounded bg-surface-muted/70" />
                <div class="h-3 w-3/4 animate-pulse rounded bg-surface-muted/70" />
                <div class="mt-5 h-36 w-full animate-pulse rounded bg-surface-muted/50" />
              </div>
            </div>
          </Transition>
          <UiOutlineRail
            :items="outlineItems"
            :active-id="activeOutlineId"
            :label="t('spaces.inspector.reader.outline')"
            @select="selectOutlineItem"
          />
        </div>
      </div>
      <SpacePdfOcrDrawer
        v-if="pageRecognizedPassages.length"
        :page="lifecycle.currentPage.value"
        :passages="pageRecognizedPassages"
      />
    </div>
  </div>
</template>

<style scoped>
.pdf-skeleton-leave-active {
  transition: opacity 160ms ease-out;
}

.pdf-skeleton-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .pdf-skeleton-leave-active {
    transition: none;
  }
}
</style>
