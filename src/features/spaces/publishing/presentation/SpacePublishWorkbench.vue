<script setup lang="ts">
import { tinykeys } from "tinykeys";
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { useSpaceStore } from "../../session/space-store";
import type { PlatformDraftState } from "../draft-state";
import { platformLabelKey } from "../publish-labels";
import { setLatestPublishFillSnapshot } from "../use-publish-browser";
import { usePublishWorkbench } from "../use-publish-workbench";
import SpacePublishComposer from "./SpacePublishComposer.vue";
import SpacePublishDeliveryFooter from "./SpacePublishDeliveryFooter.vue";
import SpacePublishPreview from "./SpacePublishPreview.vue";
import SpacePublishTopBar from "./SpacePublishTopBar.vue";

const emit = defineEmits<{ close: [] }>();
const { t, locale } = useI18n();
const store = useSpaceStore();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);

const wb = usePublishWorkbench({
  spaceId: () => store.activeSpaceId ?? "",
  locale: () => locale.value,
  citationsHeading: () => t("spaces.publishing.composer.citationsHeading"),
  emptySourceMessage: () => t("spaces.publishing.constraints.emptyContent"),
});

const showPreview = ref(true);
const narrowPane = ref<"edit" | "preview">("edit");
const viewportWidth = ref(typeof window !== "undefined" ? window.innerWidth : 1280);
const copied = ref(false);
const activeCardSlideIndex = ref(0);
const focusedThreadIndex = ref(0);

const isNarrowViewport = computed(() => viewportWidth.value < 860);
const browserOpen = computed(() => store.rightSidebarMode === "browser");
const activePlatformHasErrors = computed(() =>
  wb.activeIssues.value.some((issue) => issue.severity === "error"),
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

watch(
  () => store.publishTargetNodeIds,
  (ids) => {
    if (ids && ids.length > 0) void wb.initializeForNodes(ids);
  },
  { immediate: true },
);

watch(
  [wb.activePlatform, wb.activePayload, wb.activeAssets],
  ([platformId, payload, assets]) => setLatestPublishFillSnapshot({ platformId, payload, assets }),
  { immediate: true, deep: true },
);

watch(
  () => wb.activePlatform.value,
  () => {
    activeCardSlideIndex.value = 0;
    focusedThreadIndex.value = 0;
  },
);

const onResize = () => {
  viewportWidth.value = window.innerWidth;
};

let unbindKeys: (() => void) | null = null;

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
  for (let i = 1; i <= 9; i++) {
    keymap[`$mod+Digit${i}`] = (e) => {
      const target = wb.selectedPlatforms.value[i - 1];
      if (!target) return;
      e.preventDefault();
      wb.selectActivePlatform(target);
    };
  }
  unbindKeys = tinykeys(window, keymap);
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

function openSideBrowser(platformId: SocialPlatformId, autoFill: boolean) {
  setLatestPublishFillSnapshot({
    platformId,
    payload: wb.activePayload.value,
    assets: wb.activeAssets.value,
  });
  store.publishBrowserIntent = { platformId, autoFill, nonce: Date.now() };
  store.rightSidebarMode = "browser";
  rightSidebar?.open();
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
    window.setTimeout(() => (copied.value = false), 1800);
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

async function handleDispatch() {
  const platformId = wb.activePlatform.value;
  const platform = t(platformLabelKey(platformId));
  try {
    if (wb.dispatch.deliveryChannel.value === "builtin_browser") {
      await wb.dispatchPlatform(platformId);
      openSideBrowser(platformId, true);
      toast.success(t("spaces.publishing.toasts.dispatched", { platform }));
      return;
    }
    const result = await wb.dispatchPlatform(platformId);
    if (result.errors.length > 0) return void toast.error(result.errors[0]!.message);
    const key = result.fellBackToClipboard
      ? "spaces.publishing.toasts.dispatchedFallback"
      : "spaces.publishing.toasts.dispatched";
    toast.success(t(key, { platform }));
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}
</script>

<template>
  <section class="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden bg-surface-canvas">
    <SpacePublishTopBar
      v-model:show-preview="showPreview"
      v-model:narrow-pane="narrowPane"
      v-model:tone="wb.tone.value"
      v-model:length="wb.length.value"
      v-model:audience="wb.audience.value"
      v-model:target-language="wb.targetLanguage.value"
      v-model:include-citations="wb.includeCitations.value"
      v-model:custom-instruction="wb.customInstruction.value"
      :selected-platforms="wb.selectedPlatforms.value"
      :active-platform="wb.activePlatform.value"
      :issue-counts="issueCountsByPlatform"
      :sources="wb.sources.value"
      :generating="wb.activeDraft.value.generating"
      :stream-buffer="wb.activeDraft.value.streamBuffer"
      :last-error="wb.activeDraft.value.lastError"
      :is-narrow-viewport="isNarrowViewport"
      :browser-open="browserOpen"
      @back="emit('close')"
      @toggle-platform="wb.togglePlatform"
      @select-platform="wb.selectActivePlatform"
      @reorder-source="wb.reorderSources"
      @remove-source="wb.removeSourceNode"
      @add-linked-source="(nodeId) => void wb.addSourceNodes([nodeId])"
      @change-source-inclusion="wb.refreshUntouchedDrafts"
      @toggle-browser="openSideBrowser(wb.activePlatform.value, false)"
      @generate-current="handleGenerateCurrent"
      @generate-all="handleGenerateAll"
      @cancel-generation="wb.cancelGeneration(wb.activePlatform.value)"
    />

    <div
      class="grid min-h-0 min-w-0 flex-1 overflow-hidden"
      :class="!isNarrowViewport && showPreview ? 'grid-cols-[minmax(380px,52%)_minmax(360px,48%)]' : 'grid-cols-1'"
    >
      <div v-show="!isNarrowViewport || narrowPane === 'edit'" class="flex min-h-0 min-w-0 flex-col bg-surface-canvas">
        <main class="min-h-0 flex-1 overflow-y-auto px-8 pt-6 pb-8">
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
        <SpacePublishDeliveryFooter
          v-model:channel="wb.dispatch.deliveryChannel.value"
          :platform-id="wb.activePlatform.value"
          :dispatching="wb.dispatch.dispatching.value"
          :has-errors="activePlatformHasErrors"
          :copied="copied"
          :issues="wb.activeIssues.value"
          :generating="wb.activeDraft.value.generating"
          @copy="void handleCopyFormatted()"
          @export-bundle="void handleExportBundle()"
          @dispatch="void handleDispatch()"
          @fix-with-ai="void handleFixWithAi($event)"
        />
      </div>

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
