<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { useElementSize } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { SplitterGroup, SplitterPanel } from "reka-ui";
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
import UiButton from "../../shared/ui/UiButton.vue";
import UiSplitterHandle from "../../shared/ui/UiSplitterHandle.vue";
import SpaceCanvas from "./canvas/workbench/presentation/SpaceCanvas.vue";
import { restoreConversationRuns } from "./conversations/conversation-run-observation";
import { enrichmentProjectionKey } from "./enrichment/enrichment-projection-key";
import { useEnrichmentTaskProjection } from "./enrichment/use-enrichment-task-projection";
import SpaceImageEditLeaveDialog from "./image-editing/presentation/SpaceImageEditLeaveDialog.vue";
import SpaceSpatialTetherOverlay from "./reading/presentation/SpaceSpatialTetherOverlay.vue";
import { revealSpaceNode } from "./session/canvas/selection-actions";
import {
  SOURCE_READER_SPLIT_WIDTH_MAX,
  SOURCE_READER_SPLIT_WIDTH_MIN,
  SOURCE_READER_WIDTH_MAX,
  SOURCE_READER_WIDTH_MIN,
} from "./session/source-reader-target";
import { useSpaceStore } from "./session/space-store";
import SpaceEditorSurfaces from "./workspace/presentation/SpaceEditorSurfaces.vue";
import { registerCanvasContributions } from "./workspace/register-canvas-contributions";

const REFERENCE_SPLIT_MIN_WIDTH_PX = 620;

/**
 * Surfaces that a Space shows only on demand — a reader pane, the library, the recording dock and
 * two dialogs — stay out of the eager workspace chunk; each resolves on first use.
 */
const SpaceSourceReader = defineAsyncComponent(() => import("./reading/presentation/SpaceSourceReader.vue"));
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
const canvasHostEl = useTemplateRef<HTMLElement>("canvasHostEl");
const { width: stageWidthPx } = useElementSize(stageRoot);
const readerActive = computed(() => Boolean(store.readingTarget && store.workbench.canvas));
const readerFocused = computed(() => readerActive.value && store.readerFocusMode);
const referenceActive = computed(() => readerActive.value && Boolean(store.referenceTarget));
const readerMinWidth = computed(() =>
  readerFocused.value
    ? 100
    : referenceActive.value
      ? SOURCE_READER_SPLIT_WIDTH_MIN
      : SOURCE_READER_WIDTH_MIN,
);
const readerMaxWidth = computed(() =>
  readerFocused.value
    ? 100
    : referenceActive.value
      ? SOURCE_READER_SPLIT_WIDTH_MAX
      : SOURCE_READER_WIDTH_MAX,
);
const readerTargetWidth = computed(() =>
  readerFocused.value
    ? 100
    : referenceActive.value
      ? Math.max(store.readerWidth, store.splitReaderWidth)
      : store.readerWidth,
);
/** Computed from the Space stage width so Reference Panel mounts directly in split mode without a 1-frame overlay flash. */
const canSplitReference = computed(
  () => stageWidthPx.value === 0 || (stageWidthPx.value * readerTargetWidth.value) / 100 >= REFERENCE_SPLIT_MIN_WIDTH_PX,
);
const readerPanel = useTemplateRef<InstanceType<typeof SplitterPanel>>("readerPanel");
watch(
  [readerFocused, referenceActive],
  () => {
    if (!readerActive.value) return;
    readerPanel.value?.resize(readerTargetWidth.value);
  },
  { flush: "post" },
);

function handleReaderResize(size: number) {
  if (readerFocused.value) return;
  if (referenceActive.value) store.setSplitReaderWidth(size);
  else store.setReaderWidth(size);
}

const canvasVisible = computed(
  () => workspaceVisible.value && store.workbench.canvas && !readerFocused.value,
);
const { ready, surface } = storeToRefs(store);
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
        <SplitterGroup direction="horizontal" class="absolute inset-0 outline-none">
          <template v-if="readerActive">
            <SplitterPanel
              :key="`source-reader:${store.activeSpaceId ?? ''}`"
              ref="readerPanel"
              id="source-reader"
              :order="1"
              :min-size="readerMinWidth"
              :default-size="readerTargetWidth"
              :max-size="readerMaxWidth"
              class="flex min-h-0 flex-col"
              @resize="handleReaderResize"
            >
              <SpaceSourceReader host="canvas" :can-split-reference="canSplitReference" />
            </SplitterPanel>
            <UiSplitterHandle v-if="!readerFocused" />
          </template>
          <SplitterPanel
            v-show="!readerFocused"
            id="space-canvas"
            :order="2"
            :min-size="readerFocused ? 0 : referenceActive ? 16 : 32"
            class="relative flex min-h-0 flex-col outline-none"
          >
            <div ref="canvasHostEl" class="relative flex min-h-0 flex-1 flex-col">
              <SpaceCanvas :rendering-enabled="canvasVisible" />
            </div>
          </SplitterPanel>
        </SplitterGroup>
        <SpaceSpatialTetherOverlay
          :stage-root="stageRoot"
          :canvas-host="canvasHostEl"
          :enabled="readerActive && !readerFocused && canvasVisible"
        />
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
