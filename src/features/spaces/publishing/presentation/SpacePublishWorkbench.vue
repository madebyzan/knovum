<script setup lang="ts">
import { useWindowSize } from "@vueuse/core";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { useSpaceStore } from "../../session/space-store";
import { isVideoAsset, type PlatformDraftState } from "../draft-state";
import type { MediaPickKind } from "../media-staging";
import { buildPublishCalloutLabels, platformLabelKey } from "../publish-labels";
import { usePublishWorkbench } from "../use-publish-workbench";
import SpacePublishComposer from "./SpacePublishComposer.vue";
import SpacePublishEditorBar from "./SpacePublishEditorBar.vue";
import SpacePublishingCenter from "./SpacePublishingCenter.vue";
import SpacePublishPreview from "./SpacePublishPreview.vue";
import SpacePublishRunStatus from "./SpacePublishRunStatus.vue";
import SpacePublishTopBar from "./SpacePublishTopBar.vue";
import { usePublishWorkbenchShortcuts } from "./use-publish-workbench-shortcuts";

const emit = defineEmits<{
  close: [];
  revealNode: [spaceId: string, nodeId: string];
}>();
const { t, locale } = useI18n();
const store = useSpaceStore();

const wb = usePublishWorkbench({
  spaceId: () => store.activeSpaceId ?? "",
  locale: () => locale.value,
  citationsHeading: () => t("spaces.publishing.composer.citationsHeading"),
  calloutLabels: () => buildPublishCalloutLabels(t),
  emptySourceMessage: () => t("spaces.publishing.constraints.emptyContent"),
});

const showPreview = ref(true);
const showHistory = ref(false);
const narrowPane = ref<"edit" | "preview">("edit");
const { width: viewportWidth } = useWindowSize();
const copied = ref(false);
const activeSlideIndex = ref(0);
const focusedThreadIndex = ref(0);
let copyResetTimer: ReturnType<typeof setTimeout> | undefined;

const isNarrowViewport = computed(() => viewportWidth.value < 860);
const activePlatformHasErrors = computed(() =>
  wb.activeIssues.value.some((issue) => issue.severity === "error"),
);
const activeLiveUpdate = computed(() => {
  const id = wb.dispatch.activeRecordId.value;
  return id ? (wb.dispatch.liveUpdates.value[id] ?? null) : null;
});
const dismissedRunId = ref<string | null>(null);
watch(
  () => wb.dispatch.activeRecordId.value,
  () => (dismissedRunId.value = null),
);
const visibleLiveUpdate = computed(() =>
  activeLiveUpdate.value && dismissedRunId.value !== activeLiveUpdate.value.recordId
    ? activeLiveUpdate.value
    : null,
);
const issueCountsByPlatform = computed<Record<string, { errors: number; warnings: number }>>(() => {
  const counts: Record<string, { errors: number; warnings: number }> = {};
  for (const id of wb.selectedPlatforms.value) {
    const list = wb.issuesByPlatform.value[id] ?? [];
    counts[id] = {
      errors: list.filter((i) => i.severity === "error").length,
      warnings: list.filter((i) => i.severity === "warning").length,
    };
  }
  return counts;
});

function resetPreviewFocus() {
  activeSlideIndex.value = 0;
  focusedThreadIndex.value = 0;
}

watch(
  () => store.publishTargetNodeIds,
  (ids) => {
    if (!ids?.length) return;
    resetPreviewFocus();
    void wb.initializeForNodes(ids);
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

onBeforeUnmount(() => clearTimeout(copyResetTimer));

usePublishWorkbenchShortcuts({
  onTogglePreview: () => (showPreview.value = !showPreview.value),
  onCopyFormatted: () => void handleCopyFormatted(),
  onSelectPlatform: wb.selectActivePlatform,
});

function handleRepurpose(_spaceId: string, nodeIds: string[]) {
  showHistory.value = false;
  resetPreviewFocus();
  void wb.initializeForNodes(nodeIds);
}

function updateActiveDraft(patch: Partial<PlatformDraftState>) {
  const draft = wb.ensureDraft(wb.activePlatform.value);
  Object.assign(draft, patch);
  draft.userEdited = true;
  if ("title" in patch || "digest" in patch || "bodyMarkdown" in patch || "threadItems" in patch) {
    draft.bodyEdited = true;
  }
}

function addTagToActive(tag: string) {
  const draft = wb.ensureDraft(wb.activePlatform.value);
  if (draft.tags.includes(tag)) return;
  draft.tags = [...draft.tags, tag];
  draft.userEdited = true;
}

function removeTagFromActive(tag: string) {
  const draft = wb.ensureDraft(wb.activePlatform.value);
  draft.tags = draft.tags.filter((item) => item !== tag);
  draft.userEdited = true;
}

async function runToastAction(action: () => Promise<void>) {
  try {
    await action();
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}
async function handleGenerateCurrent() {
  await wb.generateForPlatform(wb.activePlatform.value);
  if (wb.activeDraft.value.lastError) toast.error(wb.activeDraft.value.lastError);
}
async function handleGenerateAll() {
  await wb.generateForAllSelected();
  const err =
    wb.activeDraft.value.lastError ??
    wb.selectedPlatforms.value.map((id) => wb.ensureDraft(id).lastError).find(Boolean);
  if (err) toast.error(err);
}
async function handleFixWithAi(instruction: string) {
  await wb.generateForPlatform(wb.activePlatform.value, instruction);
  if (wb.activeDraft.value.lastError) toast.error(wb.activeDraft.value.lastError);
}
async function handlePickMedia(kind: MediaPickKind) {
  const errors = await wb.pickLocalMediaFiles(kind);
  if (errors.length > 0) toast.error(errors[0]!);
}
async function handleCopyFormatted() {
  await runToastAction(async () => {
    await wb.dispatch.copyFormattedDraft(wb.activeDraft.value);
    copied.value = true;
    toast.success(t("spaces.publishing.toasts.copied"));
    clearTimeout(copyResetTimer);
    copyResetTimer = globalThis.setTimeout(() => (copied.value = false), 1800);
  });
}
async function handleExportBundle() {
  await runToastAction(async () => {
    if (await wb.dispatch.exportBundleForDraft(wb.activeDraft.value))
      toast.success(t("spaces.publishing.toasts.bundleExported"));
  });
}
const handleOpenManagedLogin = () =>
  runToastAction(() => wb.dispatch.openManagedLogin(wb.activePlatform.value));

async function handleDispatch() {
  const platformId = wb.activePlatform.value;
  const platform = t(platformLabelKey(platformId));
  await runToastAction(async () => {
    const result = await wb.dispatchPlatform(platformId);
    if (result.errors.length > 0) return void toast.error(result.errors[0]!.message);
    toast.success(t("spaces.publishing.toasts.dispatched", { platform }));
  });
}
</script>

<template>
  <section class="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden bg-surface-canvas">
    <SpacePublishTopBar
      v-model:show-preview="showPreview"
      v-model:show-history="showHistory"
      v-model:narrow-pane="narrowPane"
      :channel="wb.dispatch.deliveryChannel.value"
      :selected-platforms="wb.selectedPlatforms.value"
      :active-platform="wb.activePlatform.value"
      :issue-counts="issueCountsByPlatform"
      :companion="wb.dispatch.companion.value"
      :is-narrow-viewport="isNarrowViewport"
      :dispatching="wb.dispatch.dispatching.value"
      :has-errors="activePlatformHasErrors"
      :copied="copied"
      :copying="wb.dispatch.copying.value"
      :scheduled-at="wb.activeDraft.value.scheduledAt"
      @back="emit('close')"
      @toggle-platform="wb.togglePlatform"
      @select-platform="wb.selectActivePlatform"
      @select-channel="wb.dispatch.selectChannel"
      @update-scheduled-at="wb.setActiveSchedule"
      @apply-schedule-to-all="wb.applyScheduleToSupportedPlatforms"
      @open-managed-login="void handleOpenManagedLogin()"
      @copy="void handleCopyFormatted()"
      @export-bundle="void handleExportBundle()"
      @dispatch="void handleDispatch()"
    />

    <SpacePublishRunStatus
      v-if="visibleLiveUpdate"
      :update="visibleLiveUpdate"
      @dismiss="dismissedRunId = visibleLiveUpdate.recordId"
    />

    <SpacePublishingCenter
      v-if="showHistory"
      :locked-space-id="store.activeSpaceId ?? ''"
      embedded
      @reveal-node="(spaceId, nodeId) => emit('revealNode', spaceId, nodeId)"
      @repurpose="handleRepurpose"
    />

    <div
      v-else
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
          :selected-count="wb.selectedPlatforms.value.length"
          :last-error="wb.activeDraft.value.lastError"
          @reorder-source="wb.reorderSources"
          @remove-source="wb.removeSourceNode"
          @add-linked-source="(nodeId) => void wb.addSourceNodes([nodeId])"
          @change-source-inclusion="wb.refreshUntouchedDrafts"
          @generate-current="handleGenerateCurrent"
          @generate-all="handleGenerateAll"
          @cancel-generation="wb.cancelGeneration(wb.activePlatform.value)"
          @fix-with-ai="void handleFixWithAi($event)"
        />

        <main class="min-h-0 min-w-0 flex-1 overflow-y-auto px-8 pt-6 pb-12">
          <SpacePublishComposer
            v-model:active-slide-index="activeSlideIndex"
            v-model:focused-thread-index="focusedThreadIndex"
            :draft="wb.activeDraft.value"
            :assets="wb.activeAssets.value"
            :picking-media="wb.pickingMedia.value"
            @update-field="updateActiveDraft"
            @add-tag="addTagToActive"
            @remove-tag="removeTagFromActive"
            @pick-media="(kind) => void handlePickMedia(kind)"
            @remove-asset="wb.removeDraftAsset"
            @reorder-asset="wb.reorderDraftAssets"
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
        />
      </aside>
    </div>
  </section>
</template>
