<script setup lang="ts">
import { tinykeys } from "tinykeys";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { useSpaceStore } from "../../session/space-store";
import { SOCIAL_PLATFORM_CATALOG } from "../destinations/catalog";
import type { PlatformDraftState } from "../draft-state";
import { platformLabelKey } from "../publish-labels";
import { usePublishWorkbench } from "../use-publish-workbench";
import SpacePublishComposer from "./SpacePublishComposer.vue";
import SpacePublishEditorBar from "./SpacePublishEditorBar.vue";
import SpacePublishHistoryView from "./SpacePublishHistoryView.vue";
import SpacePublishPreview from "./SpacePublishPreview.vue";
import SpacePublishRunStatus from "./SpacePublishRunStatus.vue";
import SpacePublishTopBar from "./SpacePublishTopBar.vue";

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
  emptySourceMessage: () => t("spaces.publishing.constraints.emptyContent"),
});

const showPreview = ref(true);
const showHistory = ref(false);
const narrowPane = ref<"edit" | "preview">("edit");
const viewportWidth = ref(typeof window !== "undefined" ? window.innerWidth : 1280);
const copied = ref(false);
const activeCardSlideIndex = ref(0);
const focusedThreadIndex = ref(0);

const isNarrowViewport = computed(() => viewportWidth.value < 860);
const activePlatformHasErrors = computed(() =>
  wb.activeIssues.value.some((issue) => issue.severity === "error"),
);

const activeLiveUpdate = computed(() => {
  const id = wb.dispatch.activeRecordId.value;
  return id ? (wb.dispatch.liveUpdates.value[id] ?? null) : null;
});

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

watch(
  () => store.publishTargetNodeIds,
  (ids) => {
    if (ids && ids.length > 0) void wb.initializeForNodes(ids);
  },
  { immediate: true },
);

watch(
  () => wb.activePlatform.value,
  () => {
    activeCardSlideIndex.value = 0;
    focusedThreadIndex.value = 0;
  },
);

const onResize = () => (viewportWidth.value = window.innerWidth);
let unbindKeys: (() => void) | null = null;
function handleRepurpose(_spaceId: string, nodeIds: string[]) {
  showHistory.value = false;
  void wb.initializeForNodes(nodeIds);
}

onMounted(() => {
  window.addEventListener("resize", onResize);
  const keymap: Record<string, (e: KeyboardEvent) => void> = {
    "$mod+Backslash": (e) => {
      e.preventDefault();
      showPreview.value = !showPreview.value;
    },
    "$mod+Shift+KeyC": (e) => {
      e.preventDefault();
      void handleCopyFormatted();
    },
  };
  for (let i = 0; i < Math.min(9, SOCIAL_PLATFORM_CATALOG.length); i++) {
    const target = SOCIAL_PLATFORM_CATALOG[i]!.id;
    keymap[`$mod+Digit${i + 1}`] = (e) => {
      e.preventDefault();
      wb.selectActivePlatform(target);
    };
  }
  unbindKeys = tinykeys(globalThis as unknown as Window, keymap);
});

onBeforeUnmount(() => {
  window.removeEventListener("resize", onResize);
  unbindKeys?.();
  unbindKeys = null;
});

function updateActiveDraft(patch: Partial<PlatformDraftState>) {
  Object.assign(wb.activeDraft.value, patch);
  wb.activeDraft.value.userEdited = true;
}

function addTagToActive(tag: string) {
  const draft = wb.activeDraft.value;
  if (draft.tags.includes(tag)) return;
  draft.tags = [...draft.tags, tag];
  draft.userEdited = true;
}

function removeTagFromActive(tag: string) {
  const draft = wb.activeDraft.value;
  draft.tags = draft.tags.filter((item) => item !== tag);
  draft.userEdited = true;
}

async function handleGenerateCurrent() {
  await wb.generateForPlatform(wb.activePlatform.value);
  if (wb.activeDraft.value.lastError) toast.error(wb.activeDraft.value.lastError);
}

async function handleGenerateAll() {
  await wb.generateForAllSelected();
  if (wb.activeDraft.value.lastError) toast.error(wb.activeDraft.value.lastError);
}

async function handleFixWithAi(instruction: string) {
  const prev = wb.customInstruction.value;
  wb.customInstruction.value = instruction;
  try {
    await wb.generateForPlatform(wb.activePlatform.value);
    if (wb.activeDraft.value.lastError) toast.error(wb.activeDraft.value.lastError);
  } finally {
    wb.customInstruction.value = prev;
  }
}

async function handleCopyFormatted() {
  try {
    await wb.dispatch.copyFormattedDraft(wb.activeDraft.value);
    copied.value = true;
    toast.success(t("spaces.publishing.toasts.copied"));
    globalThis.setTimeout(() => (copied.value = false), 1800);
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}

async function handleExportBundle() {
  try {
    const dir = await wb.dispatch.exportBundleForDraft(wb.activeDraft.value);
    if (dir) toast.success(t("spaces.publishing.toasts.bundleExported"));
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}

async function handleRenderCards() {
  try {
    await wb.stageVisualCards(wb.activePlatform.value);
    const count = wb.activeDraft.value.stagedCardAssets.length;
    if (count > 0) toast.success(t("spaces.publishing.cards.stagedReady", { count }));
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}

async function handleOpenManagedLogin() {
  try {
    await wb.dispatch.openManagedLogin(wb.activePlatform.value);
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}

async function handleDispatch() {
  const platformId = wb.activePlatform.value;
  const platform = t(platformLabelKey(platformId));
  try {
    const result = await wb.dispatchPlatform(platformId);
    if (result.errors.length > 0) return void toast.error(result.errors[0]!.message);
    toast.success(t("spaces.publishing.toasts.dispatched", { platform }));
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}
</script>

<template>
  <section class="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden bg-surface-canvas">
    <SpacePublishTopBar
      v-model:show-preview="showPreview"
      v-model:show-history="showHistory"
      v-model:narrow-pane="narrowPane"
      v-model:channel="wb.dispatch.deliveryChannel.value"
      :selected-platforms="wb.selectedPlatforms.value"
      :active-platform="wb.activePlatform.value"
      :issue-counts="issueCountsByPlatform"
      :companion="wb.dispatch.companion.value"
      :is-narrow-viewport="isNarrowViewport"
      :dispatching="wb.dispatch.dispatching.value"
      :has-errors="activePlatformHasErrors"
      :copied="copied"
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

    <SpacePublishRunStatus v-if="activeLiveUpdate" :update="activeLiveUpdate" />

    <SpacePublishHistoryView
      v-if="showHistory"
      :space-id="store.activeSpaceId ?? ''"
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
      <main
        v-show="!isNarrowViewport || narrowPane === 'edit'"
        class="min-h-0 min-w-0 overflow-y-auto bg-surface-canvas px-8 pt-6 pb-12"
      >
        <SpacePublishEditorBar
          v-model:tone="wb.tone.value"
          v-model:length="wb.length.value"
          v-model:audience="wb.audience.value"
          v-model:target-language="wb.targetLanguage.value"
          v-model:include-citations="wb.includeCitations.value"
          v-model:custom-instruction="wb.customInstruction.value"
          :sources="wb.sources.value"
          :issues="wb.activeIssues.value"
          :generating="wb.activeDraft.value.generating"
          :selected-count="wb.selectedPlatforms.value.length"
          :stream-buffer="wb.activeDraft.value.streamBuffer"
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

        <SpacePublishComposer
          v-model:active-card-slide-index="activeCardSlideIndex"
          v-model:focused-thread-index="focusedThreadIndex"
          :draft="wb.activeDraft.value"
          :assets="wb.activeAssets.value"
          :picking-media="wb.pickingMedia.value"
          :rendering-cards="wb.stagingCards.value"
          @update-field="updateActiveDraft"
          @add-tag="addTagToActive"
          @remove-tag="removeTagFromActive"
          @pick-media="void wb.pickLocalMediaFiles()"
          @remove-asset="wb.removeDraftAsset"
          @render-cards="void handleRenderCards()"
        />
      </main>

      <aside
        v-if="isNarrowViewport ? narrowPane === 'preview' : showPreview"
        class="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-stroke-divider"
      >
        <SpacePublishPreview
          v-model:active-slide-index="activeCardSlideIndex"
          v-model:focused-thread-index="focusedThreadIndex"
          :platform-id="wb.activePlatform.value"
          :payload="wb.activePayload.value"
          :assets="wb.activeAssets.value"
          :card-slides="wb.activeDraft.value.cardSlides"
          :card-template-id="wb.activeDraft.value.cardTemplateId"
          :card-aspect="wb.activeDraft.value.cardAspect"
        />
      </aside>
    </div>
  </section>
</template>
