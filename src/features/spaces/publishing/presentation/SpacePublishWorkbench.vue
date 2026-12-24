<script setup lang="ts">
import { tinykeys } from "tinykeys";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { toErrorMessage } from "../../../../shared/errors";
import { copyFormattedDraftToClipboard } from "../formatting/rich-html";
import { usePublishBrowser } from "../use-publish-browser";
import { usePublishWorkbench } from "../use-publish-workbench";
import SpacePublishBrowserStage from "./SpacePublishBrowserStage.vue";
import SpacePublishComposer from "./SpacePublishComposer.vue";
import SpacePublishDeliveryFooter from "./SpacePublishDeliveryFooter.vue";
import SpacePublishPreview from "./SpacePublishPreview.vue";
import SpacePublishTopBar from "./SpacePublishTopBar.vue";

const props = defineProps<{
  spaceId: string;
  initialNodeIds: readonly string[];
}>();

const emit = defineEmits<{
  close: [];
}>();

const { t } = useI18n();
const wb = usePublishWorkbench(props.spaceId, props.initialNodeIds);
const browser = usePublishBrowser(props.spaceId);

const showPreview = ref(true);
const narrowPane = ref<"edit" | "preview">("edit");
const viewportWidth = ref(typeof window !== "undefined" ? window.innerWidth : 1280);
const copied = ref(false);
const activeCardSlideIndex = ref(0);
const focusedThreadIndex = ref(0);

const isNarrowViewport = computed(() => viewportWidth.value < 860);
const showBrowserStage = computed(() => browser.activeSession.value !== null);
const activePlatformIssues = computed(() => wb.issuesByPlatform.value[wb.activePlatform.value] ?? []);
const activePlatformHasErrors = computed(() =>
  activePlatformIssues.value.some((issue) => issue.severity === "error"),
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

function onResize() {
  viewportWidth.value = window.innerWidth;
}

let unbindKeys: (() => void) | null = null;

onMounted(() => {
  window.addEventListener("resize", onResize);
  void wb.initialize();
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
      wb.activePlatform.value = target;
    };
  }
  unbindKeys = tinykeys(window, keymap);
});

onBeforeUnmount(() => {
  window.removeEventListener("resize", onResize);
  unbindKeys?.();
  unbindKeys = null;
});

watch(
  () => wb.activePlatform.value,
  () => {
    activeCardSlideIndex.value = 0;
    focusedThreadIndex.value = 0;
  },
);

async function handleGenerateCurrent() {
  await wb.generateForPlatform(wb.activePlatform.value);
  if (wb.generation.lastError.value) toast.error(wb.generation.lastError.value);
}

async function handleGenerateAll() {
  await wb.generateAllSelected();
  if (wb.generation.lastError.value) toast.error(wb.generation.lastError.value);
}

async function handleFixWithAi(instruction: string) {
  await wb.generateForPlatform(wb.activePlatform.value, instruction);
  if (wb.generation.lastError.value) toast.error(wb.generation.lastError.value);
}

async function handleCopyFormatted() {
  try {
    await copyFormattedDraftToClipboard(wb.activePayload.value);
    copied.value = true;
    toast.success(t("spaces.publishing.delivery.copied"));
    window.setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch (err) {
    toast.error(toErrorMessage(err));
  }
}

async function handleOpenMediaFolder() {
  try {
    await wb.openMediaFolder();
  } catch (err) {
    toast.error(toErrorMessage(err));
  }
}

async function handleDispatch() {
  try {
    await wb.dispatchActive();
    if (wb.channel.value === "in_app_browser") {
      await browser.openSession(wb.activePlatform.value);
    }
    toast.success(t("spaces.publishing.delivery.dispatched"));
  } catch (err) {
    toast.error(toErrorMessage(err));
  }
}

async function handleToggleBrowser() {
  if (browser.activeSession.value) {
    await browser.closeActiveSession();
    return;
  }
  await browser.openSession(wb.activePlatform.value);
}

async function handleRefillBrowser() {
  await browser.refillActiveSession(wb.activePayload.value);
  toast.success(t("spaces.publishing.browser.refilled"));
}

function handleSelectPlatform(platformId: SocialPlatformId) {
  wb.activePlatform.value = platformId;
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
      :included-source-ids="wb.includedSourceIds.value"
      :has-unsourced-selection="wb.hasUnsourcedSelection.value"
      :generating="wb.generation.generating.value"
      :stream-buffer="wb.generation.streamBuffer.value"
      :last-error="wb.generation.lastError.value"
      :is-narrow-viewport="isNarrowViewport"
      :browser-open="showBrowserStage"
      @back="emit('close')"
      @toggle-platform="wb.togglePlatform"
      @select-platform="handleSelectPlatform"
      @toggle-source="wb.toggleSource"
      @select-all-sources="wb.selectAllSources"
      @clear-sources="wb.clearSources"
      @toggle-browser="handleToggleBrowser"
      @generate-current="handleGenerateCurrent"
      @generate-all="handleGenerateAll"
      @cancel-generation="wb.generation.cancel"
    />

    <div class="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <div
        class="grid min-h-0 min-w-0 flex-1 overflow-hidden"
        :class="
          !isNarrowViewport && showPreview && !showBrowserStage
            ? 'grid-cols-[minmax(380px,52%)_minmax(360px,48%)]'
            : 'grid-cols-1'
        "
      >
        <div
          v-show="!isNarrowViewport || narrowPane === 'edit'"
          class="flex min-h-0 min-w-0 flex-col bg-surface-canvas"
        >
          <main class="min-h-0 flex-1 overflow-y-auto px-8 pt-6 pb-8">
            <SpacePublishComposer
              v-model:active-card-slide-index="activeCardSlideIndex"
              v-model:focused-thread-index="focusedThreadIndex"
              :draft="wb.activeDraft.value"
              :assets="wb.activeAssets.value"
              :picking-media="wb.pickingMedia.value"
              :rendering-cards="wb.renderingCards.value"
              @update-field="wb.updateActiveDraft"
              @add-tag="wb.addTagToActive"
              @remove-tag="wb.removeTagFromActive"
              @pick-media="wb.pickMediaForActive"
              @remove-asset="wb.removeAssetFromActive"
              @render-cards="wb.renderCardsForActive"
            />
          </main>

          <SpacePublishDeliveryFooter
            v-model:channel="wb.channel.value"
            :platform-id="wb.activePlatform.value"
            :dispatching="wb.dispatch.dispatching.value"
            :has-errors="activePlatformHasErrors"
            :copied="copied"
            :issues="activePlatformIssues"
            :generating="wb.generation.generating.value"
            @copy="handleCopyFormatted"
            @open-folder="handleOpenMediaFolder"
            @dispatch="handleDispatch"
            @fix-with-ai="handleFixWithAi"
          />
        </div>

        <aside
          v-if="!showBrowserStage && (isNarrowViewport ? narrowPane === 'preview' : showPreview)"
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

      <aside
        v-if="showBrowserStage"
        class="w-[46%] min-w-96 shrink-0 border-l border-stroke-divider bg-surface-panel"
      >
        <SpacePublishBrowserStage
          :sessions="browser.sessions.value"
          :active-session="browser.activeSession.value"
          :opening="browser.opening.value"
          :refilling="browser.refilling.value"
          :active-payload="wb.activePayload.value"
          @open-platform="browser.openSession"
          @close-session="browser.closeActiveSession"
          @refill="handleRefillBrowser"
          @copy-formatted="handleCopyFormatted"
          @open-media-folder="handleOpenMediaFolder"
          @open-external="browser.openExternal"
        />
      </aside>
    </div>
  </section>
</template>
