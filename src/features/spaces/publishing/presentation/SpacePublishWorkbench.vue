<script setup lang="ts">
import { refAutoReset, useElementSize } from "@vueuse/core";
import { computed, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import type { SpacePublishTab } from "../../session/workbench-tab";
import { isVideoAsset } from "../draft-state";
import type { MediaPickKind } from "../media-staging";
import { buildPublishCalloutLabels, countIssuesByPlatform, platformLabelKey } from "../publish-labels";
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

const workbench = usePublishWorkbench({
  spaceId: () => props.tab.spaceId,
  locale: () => locale.value,
  citationsHeading: () => t("spaces.publishing.composer.citationsHeading"),
  calloutLabels: () => buildPublishCalloutLabels(t),
  emptySourceMessage: () => t("spaces.publishing.ai.noUsableSource"),
});

const showPreview = ref(true);
const narrowPane = ref<"edit" | "preview">("edit");
const workbenchRoot = useTemplateRef<HTMLElement>("workbenchRoot");
const { width: workbenchWidth } = useElementSize(workbenchRoot);
const copied = refAutoReset(false, 1800);
const activeSlideIndex = ref(0);
const focusedThreadIndex = ref(0);

const narrowViewport = computed(() => workbenchWidth.value > 0 && workbenchWidth.value < 780);
const activePlatformHasErrors = computed(() =>
  workbench.activeIssues.value.some((issue) => issue.severity === "error"),
);
const anyGenerating = computed(
  () => workbench.generatingPlatforms.value.length > 0 || workbench.batchProgress.value.active,
);
const issueCountsByPlatform = computed(() =>
  countIssuesByPlatform(workbench.selectedPlatforms.value, workbench.issuesByPlatform.value),
);

const resetPreviewFocus = () => ((activeSlideIndex.value = 0), (focusedThreadIndex.value = 0));

watch(
  () => props.active,
  (active) => {
    workbench.dispatch.setPollingActive(active);
    if (active) void workbench.dispatch.startListeners();
  },
  { immediate: true },
);
watch(
  () => [props.tab.spaceId, props.tab.nodeIds.join(",")] as const,
  () => {
    if (!props.tab.nodeIds.length) return;
    resetPreviewFocus();
    void workbench.initializeForNodes([...props.tab.nodeIds]);
  },
  { immediate: true },
);
watch(() => workbench.activePlatform.value, resetPreviewFocus);
watch(
  () =>
    [
      workbench.activeAssets.value.filter((asset) => !isVideoAsset(asset)).length,
      workbench.activeDraft.value.threadItems.length,
    ] as const,
  ([imageCount, threadCount]) => {
    if (activeSlideIndex.value >= imageCount) activeSlideIndex.value = Math.max(0, imageCount - 1);
    if (focusedThreadIndex.value >= threadCount) focusedThreadIndex.value = Math.max(0, threadCount - 1);
  },
);

usePublishWorkbenchShortcuts({
  selectedPlatforms: () => workbench.selectedPlatforms.value,
  onTogglePreview: () => props.active && (showPreview.value = !showPreview.value),
  onCopyFormatted: () => props.active && void handleCopyFormatted(),
  onSelectPlatform: (id) => props.active && workbench.selectActivePlatform(id),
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
    workbench.activeDraft.value.lastError ??
    workbench.selectedPlatforms.value.map((id) => workbench.ensureDraft(id).lastError).find(Boolean);
  if (err) toast.error(err);
}
const handleGenerateCurrent = () =>
  runGeneration(() => workbench.generateForPlatform(workbench.activePlatform.value));
const handleGenerateUnadapted = () => runGeneration(() => workbench.generateForUnadapted());
const handleGenerateAll = () => runGeneration(() => workbench.generateForAllSelected());
const handleFixWithAi = (instruction: string) =>
  runGeneration(() => workbench.generateForPlatform(workbench.activePlatform.value, instruction));
const handlePickMedia = async (kind: MediaPickKind) => {
  const [firstError] = await workbench.pickLocalMediaFiles(kind);
  if (firstError) toast.error(firstError);
};
const handleCopyFormatted = () =>
  runToastAction(async () => {
    await workbench.dispatch.copyFormattedDraft(workbench.activeDraft.value);
    copied.value = true;
  });
const handleExportBundle = () =>
  runToastAction(async () => {
    if (await workbench.dispatch.exportBundleForDraft(workbench.activeDraft.value))
      toast.success(t("spaces.publishing.toasts.bundleExported"));
  });
const handleOpenManagedLogin = () =>
  runToastAction(() => workbench.dispatch.openManagedLogin(workbench.activePlatform.value));

async function handleDispatchCurrent() {
  const platformId = workbench.activePlatform.value;
  const platform = t(platformLabelKey(platformId));
  await runToastAction(async () => {
    const result = await workbench.dispatchPlatform(platformId);
    if (result.errors.length > 0) return void toast.error(result.errors[0]!.message);
    toast.success(t("spaces.publishing.toasts.dispatched", { platform }));
  });
}

async function handleDispatchPrimary() {
  if (workbench.selectedPlatforms.value.length <= 1) return handleDispatchCurrent();
  await runToastAction(async () => {
    const result = await workbench.dispatchReadyPlatforms();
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
  <section
    ref="workbenchRoot"
    class="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden bg-surface-canvas"
  >
    <SpacePublishTopBar
      v-model:show-preview="showPreview"
      v-model:narrow-pane="narrowPane"
      :channel="workbench.dispatch.deliveryChannel.value"
      :selected-platforms="workbench.selectedPlatforms.value"
      :active-platform="workbench.activePlatform.value"
      :issue-counts="issueCountsByPlatform"
      :generating-platforms="workbench.generatingPlatforms.value"
      :ai-generated-platforms="workbench.aiGeneratedPlatforms.value"
      :live-updates-by-platform="workbench.dispatch.latestUpdateByPlatform.value"
      :companion="workbench.dispatch.companion.value"
      :narrow-viewport="narrowViewport"
      :dispatching="workbench.dispatch.dispatching.value"
      :active-has-errors="activePlatformHasErrors"
      :ready-count="workbench.readyPlatforms.value.length"
      :blocked-count="workbench.blockedPlatforms.value.length"
      :scheduled-at="workbench.activeDraft.value.scheduledAt"
      :can-schedule="workbench.canScheduleActive.value"
      @toggle-platform="workbench.togglePlatform"
      @select-platform="workbench.selectActivePlatform"
      @select-channel="workbench.dispatch.selectChannel"
      @update-scheduled-at="workbench.setActiveSchedule"
      @apply-schedule-to-all="workbench.applyScheduleToSupportedPlatforms"
      @open-managed-login="void handleOpenManagedLogin()"
      @export-bundle="void handleExportBundle()"
      @dispatch-primary="void handleDispatchPrimary()"
      @dispatch-current-only="void handleDispatchCurrent()"
    />

    <Transition name="run-dock">
      <SpacePublishRunStatus
        v-if="workbench.dispatch.batchUpdates.value.length > 0"
        :updates="workbench.dispatch.batchUpdates.value"
        :active-platform="workbench.activePlatform.value"
        @select-platform="workbench.selectActivePlatform"
        @dismiss="workbench.dispatch.dismissBatch()"
      />
    </Transition>

    <div
      class="grid min-h-0 min-w-0 flex-1 overflow-hidden"
      :class="
        !narrowViewport && showPreview ? 'grid-cols-[minmax(380px,52%)_minmax(360px,48%)]' : 'grid-cols-1'
      "
    >
      <div
        v-show="!narrowViewport || narrowPane === 'edit'"
        class="flex min-h-0 min-w-0 flex-col overflow-hidden bg-surface-canvas"
      >
        <SpacePublishEditorBar
          v-model:tone="workbench.tone.value"
          v-model:length="workbench.length.value"
          v-model:audience="workbench.audience.value"
          v-model:target-language="workbench.targetLanguage.value"
          v-model:include-citations="workbench.includeCitations.value"
          v-model:custom-instruction="workbench.customInstruction.value"
          v-model:ai-target="workbench.aiTarget.value"
          :sources="workbench.sources.value"
          :issues="workbench.activeIssues.value"
          :generating="workbench.activeDraft.value.generating"
          :any-generating="anyGenerating"
          :generation-phase="workbench.activeDraft.value.generationPhase"
          :batch-progress="workbench.batchProgress.value"
          :selected-count="workbench.selectedPlatforms.value.length"
          :unadapted-count="workbench.unadaptedPlatforms.value.length"
          :last-error="workbench.activeDraft.value.lastError"
          @reorder-source="workbench.reorderSources"
          @remove-source="workbench.removeSourceNode"
          @add-linked-source="(nodeId) => void workbench.addSourceNodes([nodeId])"
          @change-source-inclusion="workbench.refreshUntouchedDrafts"
          @generate-current="handleGenerateCurrent"
          @generate-pending="handleGenerateUnadapted"
          @generate-all="handleGenerateAll"
          @cancel-generation="workbench.cancelAllGeneration()"
          @fix-with-ai="void handleFixWithAi($event)"
        />

        <main class="min-h-0 min-w-0 flex-1 overflow-y-auto px-8 pt-6 pb-12">
          <SpacePublishComposer
            v-model:active-slide-index="activeSlideIndex"
            v-model:focused-thread-index="focusedThreadIndex"
            :draft="workbench.activeDraft.value"
            :assets="workbench.activeAssets.value"
            :picking-media="workbench.pickingMedia.value"
            :body-copied="copied"
            :body-copying="workbench.dispatch.copying.value"
            @update-field="workbench.updateActiveDraft"
            @add-tag="workbench.addTagToActive"
            @remove-tag="workbench.removeTagFromActive"
            @pick-media="(kind) => void handlePickMedia(kind)"
            @remove-asset="workbench.removeDraftAsset"
            @reorder-asset="workbench.reorderDraftAssets"
            @copy-body="void handleCopyFormatted()"
            @set-x-tier="workbench.setXAccountTier"
            @set-x-format="workbench.setXPostFormat"
          />
        </main>
      </div>

      <aside
        v-if="narrowViewport ? narrowPane === 'preview' : showPreview"
        class="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-stroke-divider"
      >
        <SpacePublishPreview
          v-model:active-slide-index="activeSlideIndex"
          v-model:focused-thread-index="focusedThreadIndex"
          :platform-id="workbench.activePlatform.value"
          :payload="workbench.activePayload.value"
          :assets="workbench.activeAssets.value"
          :x-options="workbench.activeXOptions.value"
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
