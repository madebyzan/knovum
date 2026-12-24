<script setup lang="ts">
import { tinykeys } from "tinykeys";
import { computed, inject, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import { useSpaceStore } from "../../session/space-store";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import { setLatestPublishFillSnapshot } from "../use-publish-browser";
import { usePublishWorkbench } from "../use-publish-workbench";
import SpacePublishComposer from "./SpacePublishComposer.vue";
import SpacePublishDeliveryFooter from "./SpacePublishDeliveryFooter.vue";
import SpacePublishHistoryView from "./SpacePublishHistoryView.vue";
import SpacePublishPreview from "./SpacePublishPreview.vue";
import SpacePublishTopBar from "./SpacePublishTopBar.vue";

const emit = defineEmits<{ close: [] }>();

const { t, locale } = useI18n();
const router = useRouter();
const store = useSpaceStore();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);

const stageRef = useTemplateRef<HTMLElement>("stageRef");
const stageWidth = ref(1100);
const showHistory = ref(false);
const showPreview = ref(true);
const narrowPane = ref<"edit" | "preview">("edit");
const activeCardSlideIndex = ref(0);
const focusedThreadIndex = ref(0);

const studio = usePublishWorkbench({
  spaceId: () => store.activeSpaceId ?? "",
  locale: () => locale.value,
  citationsHeading: () => t("spaces.publishing.composer.citationsHeading"),
  emptySourceMessage: () => t("spaces.publishing.constraints.emptyContent"),
});

const canSplitPreview = computed(() => stageWidth.value >= 860);
const showEditorColumn = computed(() => canSplitPreview.value || narrowPane.value === "edit");
const showPreviewColumn = computed(() =>
  canSplitPreview.value ? showPreview.value : narrowPane.value === "preview",
);
const hasHardBlockingErrors = computed(() =>
  studio.activeIssues.value.some(
    (issue) => issue.code === "empty-content" || issue.code === "image-too-large",
  ),
);

function selectPlatformByIndex(index: number) {
  const target = studio.selectedPlatforms.value[index];
  if (target) studio.selectActivePlatform(target);
}

let resizeObserver: ResizeObserver | undefined;
let unbindKeys: (() => void) | undefined;

onMounted(() => {
  if (stageRef.value) {
    stageWidth.value = stageRef.value.clientWidth || 1100;
    resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) stageWidth.value = width;
    });
    resizeObserver.observe(stageRef.value);
  }
  const bindings: Record<string, (e: KeyboardEvent) => void> = {
    "$mod+Backslash": (e) => {
      if (!canSplitPreview.value) return;
      e.preventDefault();
      showPreview.value = !showPreview.value;
    },
    "$mod+Shift+KeyC": (e) => {
      e.preventDefault();
      handleCopy();
    },
  };
  for (let i = 0; i < 6; i += 1) {
    bindings[`$mod+${i + 1}`] = (e) => {
      e.preventDefault();
      selectPlatformByIndex(i);
    };
  }
  unbindKeys = tinykeys(window, bindings);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  unbindKeys?.();
});

watch(
  () => studio.activePlatform.value,
  () => {
    activeCardSlideIndex.value = 0;
    focusedThreadIndex.value = 0;
  },
);

watch(
  () => [store.activeSpaceId ?? "", (store.publishTargetNodeIds ?? []).join(",")] as const,
  ([spaceId, idsKey]) => {
    if (!spaceId || !idsKey) return;
    showHistory.value = false;
    narrowPane.value = "edit";
    void studio.initializeForNodes(store.publishTargetNodeIds ?? []);
  },
  { immediate: true },
);

watch(
  [studio.activePlatform, studio.activePayload, studio.activeAssets],
  ([platformId, payload, assets]) => {
    setLatestPublishFillSnapshot({ platformId, payload, assets: [...assets] });
  },
  { immediate: true },
);

async function runToastAction(fn: () => Promise<unknown>, successKey?: string) {
  try {
    const res = await fn();
    if (successKey && res !== null) toast.success(t(successKey));
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}

function openSideBrowser(autoFill: boolean) {
  setLatestPublishFillSnapshot({
    platformId: studio.activePlatform.value,
    payload: studio.activePayload.value,
    assets: [...studio.activeAssets.value],
  });
  store.publishBrowserIntent = { platformId: studio.activePlatform.value, autoFill, nonce: Date.now() };
  store.rightSidebarMode = "browser";
  rightSidebar?.open();
}

async function handleDispatch() {
  const platformId = studio.activePlatform.value;
  if (studio.dispatch.deliveryChannel.value === "builtin_browser") {
    if (studio.activeDraft.value.cardSlides.length > 0 && studio.activeDraft.value.stagedCardAssets.length === 0) {
      await studio.stageVisualCards(platformId);
    }
    if (store.activeSpaceId) void studio.dispatch.dispatchDrafts([studio.activeDraft.value], "builtin_browser");
    openSideBrowser(true);
    return;
  }
  const { succeeded, errors, fellBackToClipboard } = await studio.dispatchPlatform(platformId);
  if (succeeded.length > 0) {
    const key = fellBackToClipboard ? "spaces.publishing.toasts.dispatchedFallback" : "spaces.publishing.toasts.dispatched";
    toast.success(t(key, { platform: t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]) }));
  }
  for (const err of errors) toast.error(`${t(PUBLISH_PLATFORM_LABEL_KEYS[err.platformId])}: ${err.message}`);
}

function handleRevealNode(nodeId: string) {
  emit("close");
  revealSpaceNode(nodeId);
}

const handleCopy = () =>
  void runToastAction(() => studio.dispatch.copyFormattedDraft(studio.activeDraft.value), "spaces.publishing.toasts.copied");
const handleExport = () =>
  void runToastAction(() => studio.dispatch.exportBundleForDraft(studio.activeDraft.value), "spaces.publishing.toasts.bundleExported");
const handleMarkPublished = (id: string, url?: string) =>
  void runToastAction(() => studio.dispatch.markRecordStatus(id, "published", url), "spaces.publishing.toasts.markedPublished");
</script>

<template>
  <section ref="stageRef" class="flex h-full min-h-0 flex-col bg-surface-canvas" data-testid="space-publish-workbench">
    <SpacePublishTopBar
      v-model:show-history="showHistory"
      v-model:show-preview="showPreview"
      v-model:narrow-pane="narrowPane"
      v-model:tone="studio.tone.value"
      v-model:length="studio.length.value"
      v-model:audience="studio.audience.value"
      v-model:target-language="studio.targetLanguage.value"
      v-model:include-citations="studio.includeCitations.value"
      v-model:custom-instruction="studio.customInstruction.value"
      :selected-platforms="studio.selectedPlatforms.value"
      :active-platform="studio.activePlatform.value"
      :issues-by-platform="studio.issuesByPlatform.value"
      :sources="studio.sources.value"
      :can-split-preview="canSplitPreview"
      :generating="studio.activeDraft.value.generating"
      :stream-buffer="studio.activeDraft.value.streamBuffer"
      :last-error="studio.activeDraft.value.lastError"
      @close="emit('close')"
      @toggle-platform="studio.togglePlatform"
      @select-active-platform="studio.selectActivePlatform"
      @reorder-sources="studio.reorderSources"
      @remove-source="studio.removeSourceNode"
      @add-linked-source="(nodeId) => void studio.addSourceNodes([nodeId])"
      @change-source-inclusion="studio.refreshUntouchedDrafts()"
      @open-side-browser="openSideBrowser(false)"
      @generate-current="void studio.generateForPlatform(studio.activePlatform.value)"
      @generate-all="void studio.generateForAllSelected()"
      @cancel-generation="studio.cancelGeneration(studio.activePlatform.value)"
    />

    <div v-if="studio.sourceError.value" class="p-8 text-center text-body text-fg-danger">
      {{ studio.sourceError.value }}
    </div>

    <div
      v-else-if="studio.loadingSources.value && studio.sources.value.length === 0"
      class="flex flex-1 items-center justify-center"
    >
      <UiSpinner class="size-4" />
    </div>

    <SpacePublishHistoryView
      v-else-if="showHistory"
      :records="studio.dispatch.history.value"
      :live-updates="studio.dispatch.liveUpdates.value"
      :loading="studio.dispatch.historyLoading.value"
      @mark-published="handleMarkPublished"
      @remove="(id) => void studio.dispatch.removeRecord(id)"
      @reveal-node="handleRevealNode"
    />

    <div
      v-else
      class="min-h-0 flex-1 overflow-hidden"
      :class="canSplitPreview && showPreview ? 'grid grid-cols-[minmax(420px,52%)_minmax(380px,48%)]' : 'flex flex-col'"
    >
      <div v-if="showEditorColumn" class="flex min-h-0 min-w-0 flex-1 flex-col bg-surface-canvas">
        <main class="min-h-0 flex-1 overflow-y-auto px-8 py-7">
          <div class="mx-auto max-w-2xl">
            <SpacePublishComposer
              v-model:active-card-slide-index="activeCardSlideIndex"
              v-model:focused-thread-index="focusedThreadIndex"
              :draft="studio.activeDraft.value"
              :assets="studio.activeAssets.value"
              :staging-cards="studio.stagingCards.value"
              :picking-media="studio.pickingMedia.value"
              @auto-split-thread="studio.autoSplitActiveThread"
              @stage-cards="void studio.stageVisualCards(studio.activePlatform.value)"
              @pick-media="void studio.pickLocalMediaFiles()"
              @remove-asset="studio.removeDraftAsset"
              @open-cards="studio.initCardSlidesForActiveDraft()"
            />
          </div>
        </main>

        <SpacePublishDeliveryFooter
          v-model:delivery-channel="studio.dispatch.deliveryChannel.value"
          :active-platform="studio.activePlatform.value"
          :issues="studio.activeIssues.value"
          :has-blocking-errors="hasHardBlockingErrors"
          :companion="studio.dispatch.companion.value"
          :dispatching="studio.dispatch.dispatching.value"
          :generating="studio.activeDraft.value.generating"
          @dispatch="handleDispatch"
          @copy-formatted="handleCopy"
          @export-bundle="handleExport"
          @open-gateway-settings="void router.push({ path: '/settings', query: { pane: 'localGateway' } })"
          @ai-adapt="void studio.generateForPlatform(studio.activePlatform.value)"
        />
      </div>

      <div
        v-if="showPreviewColumn"
        class="min-h-0 flex-1 overflow-hidden"
        :class="canSplitPreview && 'border-l border-stroke-divider'"
      >
        <SpacePublishPreview
          v-model:active-card-slide-index="activeCardSlideIndex"
          v-model:focused-thread-index="focusedThreadIndex"
          :platform-id="studio.activePlatform.value"
          :draft="studio.activeDraft.value"
          :payload="studio.activePayload.value"
          :assets="studio.activeAssets.value"
        />
      </div>
    </div>
  </section>
</template>
