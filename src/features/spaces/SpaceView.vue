<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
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
} from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { toast } from "vue-sonner";

import { normalizeError } from "../../foundation/errors/app-error";
import { getErrorMessage } from "../../foundation/errors/error-format";
import { registerWindowCloseCommit } from "../../foundation/lifecycle/window-close-coordinator";
import { usePreferencesStore } from "../../foundation/preferences/preferences-store";
import { overlayScopeVisibleKey } from "../../shared/contracts/overlay-scope-visibility";
import { workspaceRightSidebarKey } from "../../shared/contracts/workspace-right-sidebar";
import UiButton from "../../shared/ui/UiButton.vue";
import { restoreConversationRuns } from "./conversations/conversation-run-observation";
import { enrichmentProjectionKey } from "./enrichment/enrichment-projection-key";
import { useEnrichmentTaskProjection } from "./enrichment/use-enrichment-task-projection";
import SpaceImageEditLeaveDialog from "./image-editing/presentation/SpaceImageEditLeaveDialog.vue";
import { useSpacePublishSummaries } from "./publishing/use-space-publish-summaries";
import SpaceReaderDock from "./reading/presentation/SpaceReaderDock.vue";
import { useSpaceReaderDockLayout } from "./reading/presentation/use-space-reader-dock-layout";
import { openSpaceNode as openCanvasNode, revealSpaceNode } from "./session/canvas/selection-actions";
import { SPACE_PUBLISH_SUMMARIES_KEY } from "./session/publish-summaries-key";
import { useSpaceStore } from "./session/space-store";
import { useDesktopNotifications } from "./session/use-desktop-notifications";
import SpaceCanvas from "./workbench/presentation/SpaceCanvas.vue";
import { provideSpaceCapabilities } from "./workspace/presentation/provide-space-capabilities";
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
const SpaceSearchWorkbench = defineAsyncComponent(
  () => import("./search/presentation/SpaceSearchWorkbench.vue"),
);
const SpacePublishWorkbench = defineAsyncComponent(
  () => import("./publishing/presentation/SpacePublishWorkbench.vue"),
);
const SpacePublishingCenter = defineAsyncComponent(
  () => import("./publishing/presentation/SpacePublishingCenter.vue"),
);

registerCanvasContributions();
provideSpaceCapabilities();
const store = useSpaceStore();
const preferences = usePreferencesStore();
const router = useRouter();
const workspaceVisible = inject(overlayScopeVisibleKey)!;
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const stageRoot = useTemplateRef<HTMLElement>("stageRoot");
const dock = useSpaceReaderDockLayout({ stageRoot, workspaceVisible });

const publishWorkbenchOpen = computed(() => Boolean(store.publishTargetNodeIds?.length));
const canvasVisible = computed(
  () =>
    workspaceVisible.value &&
    store.workbench.canvas &&
    !dock.readerFocused.value &&
    !publishWorkbenchOpen.value,
);
const { ready, surface } = storeToRefs(store);
const { t } = useI18n();
const initializationError = shallowRef<Error>();
const initializing = shallowRef(false);
onBeforeUnmount(registerWindowCloseCommit(store.commitActiveSession));

async function openSpaceNode(spaceId: string, nodeId: string) {
  await store.openSpace(spaceId);
  if (!store.nodes.some((node) => node.id === nodeId))
    throw new Error(t("spaces.processing.nodeUnavailable"));
  await nextTick();
  revealSpaceNode(nodeId);
  store.openSourceReader({ nodeId, pane: "read" });
}

async function revealPublishedNode(spaceId: string, nodeId: string) {
  store.publishTargetNodeIds = undefined;
  await store.openSpace(spaceId);
  const node = store.nodeById.get(nodeId);
  if (!node) {
    toast.error(t("spaces.processing.nodeUnavailable"));
    return;
  }
  await nextTick();
  revealSpaceNode(nodeId);
  if (node.data.kind === "markdown" || node.data.kind === "note") {
    await openCanvasNode(node);
  }
}

async function openRepurposeWorkbench(spaceId: string, nodeIds: string[]) {
  if (nodeIds.length === 0) return;
  if (store.activeSpaceId !== spaceId || store.surface.kind === "publishing") {
    await store.openSpace(spaceId);
    await nextTick();
  }
  store.publishTargetNodeIds = [...nodeIds];
}

const publishSummaries = useSpacePublishSummaries(() => store.activeSpaceId);
provide(SPACE_PUBLISH_SUMMARIES_KEY, publishSummaries);

const enrichmentJobs = useEnrichmentTaskProjection({ ready, openNode: openSpaceNode });
provide(enrichmentProjectionKey, enrichmentJobs);
useDesktopNotifications({ store, rightSidebar, router, openNode: openSpaceNode });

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
    <div v-else-if="store.ready" class="relative min-h-0 flex-1">
      <div
        id="space-canvas"
        class="absolute inset-0 isolate z-0 flex min-h-0 flex-col outline-none"
        :class="{ invisible: !canvasVisible }"
        :style="dock.canvasClipStyle.value"
      >
        <SpaceCanvas :rendering-enabled="canvasVisible" :left-inset-px="dock.canvasLeftInsetPx.value" />
      </div>
      <div
        ref="stageRoot"
        class="pointer-events-none absolute top-0 right-(--workspace-trailing-edge,0px) bottom-0 left-(--workspace-leading-edge,0px) z-10"
      >
        <SpaceReaderDock
          v-if="dock.readerMounted.value"
          class="reader-dock-shell pointer-events-auto"
          :class="[
            dock.readerActive.value ? 'is-open' : 'is-closed',
            dock.suppressReaderTransition.value && 'is-instant',
          ]"
          :inert="!dock.readerActive.value"
          :active="dock.readerActive.value"
          :reading-node-id="store.readingTarget?.nodeId"
          :reader-focused="dock.readerFocused.value"
          :related-rail-visible="dock.relatedRailVisible.value"
          :reader-min-width="dock.readerMinWidth.value"
          :reader-max-width="dock.readerMaxWidth.value"
          :reader-target-width="dock.readerTargetWidth.value"
          :can-split-reference="dock.canSplitReference.value"
          :stage-width-px="dock.stageWidthPx.value"
          @resize="dock.handleReaderResize"
          @inset-change="dock.readerInsetPx.value = $event"
        />
        <div v-if="store.loading" class="pointer-events-none absolute inset-0 z-30 bg-surface-canvas" />
        <SpaceAudioRecordingDock
          v-if="store.audioRecordingTarget !== undefined"
          class="pointer-events-auto absolute bottom-3 left-1/2 z-50 -translate-x-1/2"
        />
        <section
          v-if="surface.kind === 'library'"
          class="pointer-events-auto absolute inset-0 z-40 bg-surface-canvas"
        >
          <SpaceLibrary />
        </section>
        <section
          v-if="surface.kind === 'publishing'"
          class="pointer-events-auto absolute inset-0 z-40 flex flex-col bg-surface-canvas"
        >
          <SpacePublishingCenter
            @reveal-node="(spaceId, nodeId) => void revealPublishedNode(spaceId, nodeId)"
            @repurpose="(spaceId, nodeIds) => void openRepurposeWorkbench(spaceId, nodeIds)"
          />
        </section>
        <SpaceEditorSurfaces />
        <section
          v-if="publishWorkbenchOpen && surface.kind !== 'library' && surface.kind !== 'publishing'"
          class="pointer-events-auto absolute inset-0 z-[38] bg-surface-canvas outline-none"
        >
          <SpacePublishWorkbench
            @close="store.publishTargetNodeIds = undefined"
            @reveal-node="(spaceId, nodeId) => void revealPublishedNode(spaceId, nodeId)"
          />
        </section>
        <SpaceImageEditLeaveDialog />
        <SpaceKnowledgeHealthDialog
          v-if="store.knowledgeHealthOpen"
          v-model:open="store.knowledgeHealthOpen"
        />
        <SpaceSearchWorkbench
          v-if="store.globalFindOpen"
          v-model:open="store.globalFindOpen"
          initial-scope="global"
        />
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
