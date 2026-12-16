<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { useElementSize } from "@vueuse/core";
import { storeToRefs } from "pinia";
import {
  computed,
  defineAsyncComponent,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { normalizeError } from "../../foundation/errors/app-error";
import { getErrorMessage } from "../../foundation/errors/error-format";
import { registerWindowCloseCommit } from "../../foundation/lifecycle/window-close-coordinator";
import { usePreferencesStore } from "../../foundation/preferences/preferences-store";
import { overlayScopeVisibleKey } from "../../shared/contracts/overlay-scope-visibility";
import { workspaceLayoutMotionKey } from "../../shared/contracts/workspace-layout-motion";
import UiButton from "../../shared/ui/UiButton.vue";
import SpaceCanvas from "./canvas/workbench/presentation/SpaceCanvas.vue";
import { restoreConversationRuns } from "./conversations/conversation-run-observation";
import { enrichmentProjectionKey } from "./enrichment/enrichment-projection-key";
import { useEnrichmentTaskProjection } from "./enrichment/use-enrichment-task-projection";
import SpaceImageEditLeaveDialog from "./image-editing/presentation/SpaceImageEditLeaveDialog.vue";
import SpaceReaderDock from "./reading/presentation/SpaceReaderDock.vue";
import { revealSpaceNode } from "./session/canvas/selection-actions";
import {
  REFERENCE_SPLIT_MIN_WIDTH_PX,
  SOURCE_READER_SPLIT_WIDTH_MAX,
  SOURCE_READER_SPLIT_WIDTH_MIN,
  SOURCE_READER_WIDTH_MAX,
  SOURCE_READER_WIDTH_MIN,
} from "./session/source-reader-target";
import { useSpaceStore } from "./session/space-store";
import SpaceEditorSurfaces from "./workspace/presentation/SpaceEditorSurfaces.vue";
import { registerCanvasContributions } from "./workspace/register-canvas-contributions";

/**
 * Surfaces that a Space shows only on demand — the library, recording dock, and dialogs — stay out
 * of the eager workspace chunk; each resolves on first use.
 */
const SpaceLibrary = defineAsyncComponent(() => import("./workspace/presentation/library/SpaceLibrary.vue"));
const SpaceAudioRecordingDock = defineAsyncComponent(
  () => import("./media/presentation/SpaceAudioRecordingDock.vue"),
);
const SpaceKnowledgeHealthDialog = defineAsyncComponent(
  () => import("./knowledge/presentation/SpaceKnowledgeHealthDialog.vue"),
);
const SpaceGlobalFind = defineAsyncComponent(() => import("./search/presentation/SpaceGlobalFind.vue"));

registerCanvasContributions();
const store = useSpaceStore();
const preferences = usePreferencesStore();
const workspaceVisible = inject(overlayScopeVisibleKey)!;
const stageRoot = useTemplateRef<HTMLElement>("stageRoot");
const layoutAnimating = inject(workspaceLayoutMotionKey, undefined);
const { width: measuredStageWidthPx } = useElementSize(stageRoot);
const stageWidthPx = shallowRef(measuredStageWidthPx.value);
watch(
  [measuredStageWidthPx, () => layoutAnimating?.value ?? false],
  ([width, animating]) => {
    if (!animating) stageWidthPx.value = width;
  },
  { flush: "sync", immediate: true },
);
const readerInsetPx = shallowRef(0);
/**
 * Keep SpaceReaderDock mounted once a reading surface has opened in this session so its internal
 * bounded LRU `<KeepAlive>` pool survives Space A -> Space B -> Space A switches without tearing
 * down and re-parsing PDF.js / document viewers.
 */
const readerHostMounted = shallowRef(Boolean(store.readingTarget));
watch(
  () => store.readingTarget,
  (target) => {
    if (target) readerHostMounted.value = true;
  },
  { flush: "sync" },
);
const readerMounted = computed(() => readerHostMounted.value || Boolean(store.readingTarget));
const readerActive = computed(() => workspaceVisible.value && Boolean(store.readingTarget) && store.workbench.canvas);
const readerFocused = computed(() => readerActive.value && store.readerFocusMode);
const referenceActive = computed(() => readerActive.value && Boolean(store.referenceTarget));
const readerMinWidth = computed(() =>
  readerFocused.value ? 100 : referenceActive.value ? SOURCE_READER_SPLIT_WIDTH_MIN : SOURCE_READER_WIDTH_MIN,
);
const readerMaxWidth = computed(() =>
  readerFocused.value ? 100 : referenceActive.value ? SOURCE_READER_SPLIT_WIDTH_MAX : SOURCE_READER_WIDTH_MAX,
);
const readerTargetWidth = computed(() =>
  readerFocused.value
    ? 100
    : referenceActive.value
      ? Math.max(store.readerWidth, store.splitReaderWidth)
      : store.readerWidth,
);
/** Computed from the Space stage width so Reference Reader mounts directly in split mode without a 1-frame overlay flash. */
const canSplitReference = computed(
  () =>
    stageWidthPx.value === 0 ||
    (stageWidthPx.value * readerTargetWidth.value) / 100 >= REFERENCE_SPLIT_MIN_WIDTH_PX,
);

/**
 * Suppresses the Reader Dock enter/leave slide transition during Space or workbench tab switches
 * so switching tabs never flashes or replays the open/close animation, while preserving the
 * transition for explicit in-Space open/close actions.
 */
const suppressReaderTransition = shallowRef(false);
let restoreTransitionFrame: number | undefined;

watch(
  [() => store.activeSpaceId, () => store.workbench.canvas],
  () => {
    suppressReaderTransition.value = true;
    if (restoreTransitionFrame !== undefined) cancelAnimationFrame(restoreTransitionFrame);
    restoreTransitionFrame = requestAnimationFrame(() => {
      restoreTransitionFrame = undefined;
      suppressReaderTransition.value = false;
    });
  },
  { flush: "sync" },
);

onBeforeUnmount(() => {
  if (restoreTransitionFrame !== undefined) {
    cancelAnimationFrame(restoreTransitionFrame);
    restoreTransitionFrame = undefined;
  }
});

function handleReaderResize(size: number) {
  if (readerFocused.value) return;
  if (referenceActive.value) store.setSplitReaderWidth(size);
  else store.setReaderWidth(size);
}

const canvasVisible = computed(
  () => workspaceVisible.value && store.workbench.canvas && !readerFocused.value,
);
const { ready, surface } = storeToRefs(store);
const loadingActiveSpace = computed(() => store.loading);
// Keep SpaceReaderRelatedRail mounted across same-Space editor tab switches so it hides atomically
// with SpaceReaderDock instead of unmounting/remounting on every tab switch.
const relatedRailVisible = computed(
  () =>
    Boolean(store.readingTarget) &&
    !store.readerFocusMode &&
    !store.referenceTarget &&
    !loadingActiveSpace.value &&
    surface.value.kind !== "library",
);
const canvasLeftInsetPx = computed(() => (readerActive.value && !readerFocused.value ? readerInsetPx.value : 0));
/**
 * Clips the occluded Konva region behind the opaque split Reader Dock without changing canvas
 * layout geometry, eliminating WKWebView double-compositing of Konva + PDF canvases.
 * Keeps a 24px margin so the 20px dock slide-in/out never exposes an unclipped seam.
 */
const canvasClipStyle = computed(() => {
  const inset = canvasLeftInsetPx.value;
  if (inset <= 24) return undefined;
  return { clipPath: `inset(0 0 0 ${inset - 24}px)` };
});
const { t } = useI18n();
const initializationError = shallowRef<Error>();
const initializing = shallowRef(false);
onBeforeUnmount(registerWindowCloseCommit(store.commitActiveSession));
const enrichmentJobs = useEnrichmentTaskProjection({
  ready,
  openNode: async (spaceId, nodeId) => {
    await store.openSpace(spaceId);
    if (!store.nodes.some((node) => node.id === nodeId))
      throw new Error(t("spaces.processing.nodeUnavailable"));
    await nextTick();
    revealSpaceNode(nodeId);
    store.openSourceReader({ nodeId, pane: "read" });
  },
});
provide(enrichmentProjectionKey, enrichmentJobs);

async function initialize() {
  if (initializing.value) return;
  initializing.value = true;
  initializationError.value = undefined;
  try {
    await store.initialize(t("spaces.space.inbox"), preferences.restorePreviousWorkspace);
    void restoreConversationRuns().catch((caught: unknown) => {
      toast.error(getErrorMessage(caught));
    });
  } catch (caught) {
    initializationError.value = normalizeError(caught);
  } finally {
    initializing.value = false;
  }
}

onMounted(() => void initialize());
</script>

<template>
  <div class="relative isolate flex h-full min-h-0 flex-col bg-surface-canvas">
    <div v-if="initializationError" class="grid h-full place-items-center p-8 text-center">
      <div class="max-w-sm">
        <AlertTriangle class="mx-auto size-7 text-fg-warning" />
        <h2 class="mt-3 text-title font-semibold">{{ t("spaces.space.load.failed") }}</h2>
        <p class="mt-1 text-body text-fg-secondary">
          {{ t("spaces.space.load.hint") }}
        </p>
        <p class="mt-2 text-caption text-fg-danger">{{ initializationError.message }}</p>
        <UiButton class="mt-4" :disabled="initializing" @click="initialize">{{ t("common.retry") }}</UiButton>
      </div>
    </div>
    <div v-else-if="store.ready" class="flex min-h-0 flex-1 flex-col">
      <div ref="stageRoot" class="relative min-h-0 flex-1">
        <!--
          Explicit stage stacking hierarchy:
          - z-0 isolate: `#space-canvas` (seals all canvas layers & floating selection chrome inside;
            marked `invisible` when covered by editors, library, or focus reader so WKWebView drops
            hidden Konva layers from compositing without triggering layout reflow)
          - z-20: `SpaceReaderDock` (GPU slide+fade transition; hidden via `invisible` across editor
            tabs instead of `display: none` so WKWebView retains layout box and avoids PDF re-layout)
          - z-30: cold-load veil
          - z-[35]: `SpaceEditorSurfaces` (document/video editor tabs)
          - z-40: `SpaceLibrary`
          - z-50: `SpaceAudioRecordingDock`
        -->
        <div
          id="space-canvas"
          class="absolute inset-0 z-0 isolate flex min-h-0 flex-col outline-none"
          :class="{ invisible: !canvasVisible }"
          :style="canvasClipStyle"
        >
          <SpaceCanvas :rendering-enabled="canvasVisible" :left-inset-px="canvasLeftInsetPx" />
        </div>
        <SpaceReaderDock
          v-if="readerMounted"
          class="reader-dock-shell"
          :class="[
            readerActive ? 'is-open' : 'is-closed',
            suppressReaderTransition && 'is-instant',
          ]"
          :inert="!readerActive"
          :active="readerActive"
          :active-space-id="store.activeSpaceId"
          :reading-node-id="store.readingTarget?.nodeId"
          :reader-focused="readerFocused"
          :related-rail-visible="relatedRailVisible"
          :reader-min-width="readerMinWidth"
          :reader-max-width="readerMaxWidth"
          :reader-target-width="readerTargetWidth"
          :can-split-reference="canSplitReference"
          :stage-width-px="stageWidthPx"
          @resize="handleReaderResize"
          @inset-change="readerInsetPx = $event"
        />
        <div v-if="loadingActiveSpace" class="pointer-events-none absolute inset-0 z-30 bg-surface-canvas" />
        <SpaceAudioRecordingDock
          v-if="store.audioRecordingTarget !== undefined"
          class="pointer-events-auto absolute bottom-3 left-1/2 z-50 -translate-x-1/2"
        />
        <section v-if="surface.kind === 'library'" class="absolute inset-0 z-40 bg-surface-canvas">
          <SpaceLibrary />
        </section>
        <SpaceEditorSurfaces />
        <SpaceImageEditLeaveDialog />
        <SpaceKnowledgeHealthDialog
          v-if="store.knowledgeHealthOpen"
          v-model:open="store.knowledgeHealthOpen"
        />
        <SpaceGlobalFind v-if="store.globalFindOpen" v-model:open="store.globalFindOpen" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.reader-dock-shell.is-open {
  opacity: 1;
  transform: translate3d(0, 0, 0);
  visibility: visible;
  transition:
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 160ms ease-out,
    visibility 0s linear 0s;
}

.reader-dock-shell.is-closed {
  opacity: 0;
  transform: translate3d(-20px, 0, 0);
  visibility: hidden;
  pointer-events: none;
  transition:
    transform 150ms cubic-bezier(0.4, 0, 1, 1),
    opacity 130ms ease-in,
    visibility 0s linear 150ms;
}

.reader-dock-shell.is-instant {
  transition: none;
}

@media (prefers-reduced-motion: reduce) {
  .reader-dock-shell.is-open,
  .reader-dock-shell.is-closed {
    transition: none;
  }
}
</style>
