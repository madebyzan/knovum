<script setup lang="ts">
import { refAutoReset, useWindowSize } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import type { SpacePublishTab } from "../../session/workbench-tab";
import { isVideoAsset } from "../draft-state";
import type { MediaPickKind } from "../media-staging";
import {
  buildPublishCalloutLabels,
  platformLabelKey,
  summarizeIssueCountsByPlatform,
} from "../publish-labels";
import { usePublishWorkbench } from "../use-publish-workbench";
import SpacePublishComposer from "./SpacePublishComposer.vue";
import SpacePublishEditorBar from "./SpacePublishEditorBar.vue";
import SpacePublishPreview from "./SpacePublishPreview.vue";
import SpacePublishRunStatus from "./SpacePublishRunStatus.vue";
import SpacePublishTopBar from "./SpacePublishTopBar.vue";
import { usePublishWorkbenchShortcuts } from "./use-publish-workbench-shortcuts";

const props = defineProps<{
  tab: SpacePublishTab;
  active: boolean;
}>();

const { t, locale } = useI18n();

const wb = usePublishWorkbench({
  spaceId: () => props.tab.spaceId,
  locale: () => locale.value,
  citationsHeading: () => t("spaces.publishing.composer.citationsHeading"),
  calloutLabels: () => buildPublishCalloutLabels(t),
  emptySourceMessage: () => t("spaces.publishing.ai.noUsableSource"),
});

const showPreview = ref(true);
const narrowPane = ref<"edit" | "preview">("edit");
const { width: viewportWidth } = useWindowSize();
const copied = refAutoReset(false, 1800);
const activeSlideIndex = ref(0);
const focusedThreadIndex = ref(0);

const isNarrowViewport = computed(() => viewportWidth.value < 860);
const activePlatformHasErrors = computed(() =>
  wb.activeIssues.value.some((issue) => issue.severity === "error"),
);
const isAnyGenerating = computed(
  () => wb.generatingPlatforms.value.length > 0 || wb.batchProgress.value.active,
);
const activeAdapted = computed(() => wb.activeDraft.value.aiGenerated || wb.activeDraft.value.bodyEdited);
const issueCountsByPlatform = computed(() =>
  summarizeIssueCountsByPlatform(wb.selectedPlatforms.value, wb.issuesByPlatform.value),
);

const resetPreviewFocus = () => ((activeSlideIndex.value = 0), (focusedThreadIndex.value = 0));

watch(
  () => props.active,
  (active) => {
    wb.dispatch.setPollingActive(active);
    if (active) void wb.dispatch.startListeners();
  },
  { immediate: true },
);
watch(
  () => [props.tab.spaceId, props.tab.nodeIds.join(",")] as const,
  () => {
    if (!props.tab.nodeIds.length) return;
    resetPreviewFocus();
    void wb.initializeForNodes([...props.tab.nodeIds]);
  },
  { immediate: true },
);
watch(() => wb.activePlatform.value, resetPreviewFocus);
watch(
  () =>
    [
      wb.activeAssets.value.filter((asset) => !isVideoAsset(asset)).length,
      wb.activeDraft.value.threadItems.length,
    ] as const,
  ([imgCount, threadCount]) => {
    if (activeSlideIndex.value >= imgCount) activeSlideIndex.value = Math.max(0, imgCount - 1);
    if (focusedThreadIndex.value >= threadCount) focusedThreadIndex.value = Math.max(0, threadCount - 1);
  },
);

usePublishWorkbenchShortcuts({
  selectedPlatforms: () => wb.selectedPlatforms.value,
  onTogglePreview: () => props.active && (showPreview.value = !showPreview.value),
  onCopyFormatted: () => props.active && void handleCopyFormatted(),
  onSelectPlatform: (id) => props.active && wb.selectActivePlatform(id),
});

async function runToastAction(action: () => Promise<void>) {
  try {
    await action();
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}
async function runGeneration(work: () => Promise<void>) {
  await work();
  const err =
    wb.activeDraft.value.lastError ??
    wb.selectedPlatforms.value.map((id) => wb.ensureDraft(id).lastError).find(Boolean);
  if (err) toast.error(err);
}
const handleGenerateCurrent = () => runGeneration(() => wb.generateForPlatform(wb.activePlatform.value));
const handleGeneratePending = () => runGeneration(() => wb.generateForPending());
const handleGenerateAll = () => runGeneration(() => wb.generateForAllSelected());
const handleFixWithAi = (instruction: string) =>
  runGeneration(() => wb.generateForPlatform(wb.activePlatform.value, instruction));
const handlePickMedia = async (kind: MediaPickKind) => {
  const [firstError] = await wb.pickLocalMediaFiles(kind);
  if (firstError) toast.error(firstError);
};
const handleCopyFormatted = () =>
  runToastAction(async () => {
    await wb.dispatch.copyFormattedDraft(wb.activeDraft.value);
    copied.value = true;
  });
const handleExportBundle = () =>
  runToastAction(async () => {
    if (await wb.dispatch.exportBundleForDraft(wb.activeDraft.value))
      toast.success(t("spaces.publishing.toasts.bundleExported"));
  });
const handleOpenManagedLogin = () =>
  runToastAction(() => wb.dispatch.openManagedLogin(wb.activePlatform.value));

async function handleDispatchCurrent() {
  const platformId = wb.activePlatform.value;
  const platform = t(platformLabelKey(platformId));
  await runToastAction(async () => {
    const result = await wb.dispatchPlatform(platformId);
    if (result.errors.length > 0) return void toast.error(result.errors[0]!.message);
    toast.success(t("spaces.publishing.toasts.dispatched", { platform }));
  });
}

async function handleDispatchPrimary() {
  if (wb.selectedPlatforms.value.length <= 1) return handleDispatchCurrent();
  await runToastAction(async () => {
    const result = await wb.dispatchReadyPlatforms();
    if (result.errors.length > 0) toast.error(result.errors[0]!.message);
    if (result.succeeded.length === 1) {
      const platform = t(platformLabelKey(result.succeeded[0]!.platformId));
      toast.success(t("spaces.publishing.toasts.dispatched", { platform }));
    } else if (result.succeeded.length > 1) {
      toast.success(t("spaces.publishing.toasts.dispatchedBatch", { count: result.succeeded.length }));
    }
  });
}
</script>

<template>
  <section class="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden bg-surface-canvas">
    <SpacePublishTopBar
      v-model:show-preview="showPreview"
      v-model:narrow-pane="narrowPane"
      :channel="wb.dispatch.deliveryChannel.value"
      :selected-platforms="wb.selectedPlatforms.value"
      :active-platform="wb.activePlatform.value"
      :issue-counts="issueCountsByPlatform"
      :generating-platforms="wb.generatingPlatforms.value"
      :ai-generated-platforms="wb.aiGeneratedPlatforms.value"
      :live-updates-by-platform="wb.dispatch.latestUpdateByPlatform.value"
      :companion="wb.dispatch.companion.value"
      :is-narrow-viewport="isNarrowViewport"
      :dispatching="wb.dispatch.dispatching.value"
      :active-has-errors="activePlatformHasErrors"
      :ready-count="wb.readyPlatforms.value.length"
      :blocked-count="wb.blockedPlatforms.value.length"
      :scheduled-at="wb.activeDraft.value.scheduledAt"
      :can-schedule="wb.canScheduleActive.value"
      @toggle-platform="wb.togglePlatform"
      @select-platform="wb.selectActivePlatform"
      @select-channel="wb.dispatch.selectChannel"
      @update-scheduled-at="wb.setActiveSchedule"
      @apply-schedule-to-all="wb.applyScheduleToSupportedPlatforms"
      @open-managed-login="void handleOpenManagedLogin()"
      @export-bundle="void handleExportBundle()"
      @dispatch-primary="void handleDispatchPrimary()"
      @dispatch-current-only="void handleDispatchCurrent()"
    />

    <Transition name="run-dock">
      <SpacePublishRunStatus
        v-if="wb.dispatch.batchUpdates.value.length > 0"
        :updates="wb.dispatch.batchUpdates.value"
        :active-platform="wb.activePlatform.value"
        @select-platform="wb.selectActivePlatform"
        @dismiss="wb.dispatch.dismissBatch()"
      />
    </Transition>

    <div
      class="grid min-h-0 min-w-0 flex-1 overflow-hidden"
      :class="
        !isNarrowViewport && showPreview ? 'grid-cols-[minmax(380px,52%)_minmax(360px,48%)]' : 'grid-cols-1'
      "
    >
      <div
        v-show="!isNarrowViewport || narrowPane === 'edit'"
        class="flex min-h-0 min-w-0 flex-col overflow-hidden bg-surface-canvas"
      >
        <SpacePublishEditorBar
          v-model:tone="wb.tone.value"
          v-model:length="wb.length.value"
          v-model:audience="wb.audience.value"
          v-model:target-language="wb.targetLanguage.value"
          v-model:include-citations="wb.includeCitations.value"
          v-model:custom-instruction="wb.customInstruction.value"
          v-model:ai-target="wb.aiTarget.value"
          :sources="wb.sources.value"
          :issues="wb.activeIssues.value"
          :generating="wb.activeDraft.value.generating"
          :is-any-generating="isAnyGenerating"
          :generation-phase="wb.activeDraft.value.generationPhase"
          :batch-progress="wb.batchProgress.value"
          :selected-count="wb.selectedPlatforms.value.length"
          :pending-ai-count="wb.pendingAiPlatforms.value.length"
          :active-adapted="activeAdapted"
          :last-error="wb.activeDraft.value.lastError"
          @reorder-source="wb.reorderSources"
          @remove-source="wb.removeSourceNode"
          @add-linked-source="(nodeId) => void wb.addSourceNodes([nodeId])"
          @change-source-inclusion="wb.refreshUntouchedDrafts"
          @generate-current="handleGenerateCurrent"
          @generate-pending="handleGeneratePending"
          @generate-all="handleGenerateAll"
          @cancel-generation="wb.cancelAllGeneration()"
          @fix-with-ai="void handleFixWithAi($event)"
        />

        <main class="min-h-0 min-w-0 flex-1 overflow-y-auto px-8 pt-6 pb-12">
          <SpacePublishComposer
            v-model:active-slide-index="activeSlideIndex"
            v-model:focused-thread-index="focusedThreadIndex"
            :draft="wb.activeDraft.value"
            :assets="wb.activeAssets.value"
            :picking-media="wb.pickingMedia.value"
            :body-copied="copied"
            :body-copying="wb.dispatch.copying.value"
            @update-field="wb.updateActiveDraft"
            @add-tag="wb.addTagToActive"
            @remove-tag="wb.removeTagFromActive"
            @pick-media="(kind) => void handlePickMedia(kind)"
            @remove-asset="wb.removeDraftAsset"
            @reorder-asset="wb.reorderDraftAssets"
            @copy-body="void handleCopyFormatted()"
            @set-x-tier="wb.setXAccountTier"
            @set-x-format="wb.setXPostFormat"
          />
        </main>
      </div>

      <aside
        v-if="isNarrowViewport ? narrowPane === 'preview' : showPreview"
        class="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-stroke-divider"
      >
        <SpacePublishPreview
          v-model:active-slide-index="activeSlideIndex"
          v-model:focused-thread-index="focusedThreadIndex"
          :platform-id="wb.activePlatform.value"
          :payload="wb.activePayload.value"
          :assets="wb.activeAssets.value"
          :x-options="wb.activeXOptions.value"
        />
      </aside>
    </div>
  </section>
</template>

<style scoped>
.run-dock-enter-active,
.run-dock-leave-active {
  transition:
    opacity 180ms var(--ease-standard),
    transform 180ms var(--ease-standard);
}
.run-dock-enter-from,
.run-dock-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
@media (prefers-reduced-motion: reduce) {
  .run-dock-enter-active,
  .run-dock-leave-active {
    transition: none;
  }
}
</style>
