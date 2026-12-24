<script setup lang="ts">
import { Download, Monitor, Smartphone } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { CardAspectRatio } from "../../../../shared/contracts/generated/spaces/CardAspectRatio";
import type { CardSlide } from "../../../../shared/contracts/generated/spaces/CardSlide";
import type { CardTemplateId } from "../../../../shared/contracts/generated/spaces/CardTemplateId";
import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import UiSegmentedControl, { type SegmentedOption } from "../../../../shared/ui/UiSegmentedControl.vue";
import { renderCardSlideToPng } from "../cards/card-renderer";
import { platformLabelKey } from "../publish-labels";
import PreviewLinkedinReddit from "./previews/PreviewLinkedinReddit.vue";
import PreviewTechArticle from "./previews/PreviewTechArticle.vue";
import PreviewWechatArticle from "./previews/PreviewWechatArticle.vue";
import PreviewXiaohongshuNote from "./previews/PreviewXiaohongshuNote.vue";
import PreviewXThread from "./previews/PreviewXThread.vue";
import PreviewYoutubeCard from "./previews/PreviewYoutubeCard.vue";
import PreviewZhihuArticle from "./previews/PreviewZhihuArticle.vue";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  platformId: SocialPlatformId;
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
  cardSlides: readonly CardSlide[];
  cardTemplateId: CardTemplateId;
  cardAspect: CardAspectRatio;
}>();

const activeSlideIndex = defineModel<number>("activeSlideIndex", { required: true });
const focusedThreadIndex = defineModel<number>("focusedThreadIndex", { required: true });

const { t } = useI18n();
const cardPreviews = ref<string[]>([]);
const viewportMode = ref<"mobile" | "desktop">("mobile");

const supportsViewportToggle = computed(
  () =>
    props.platformId === "wechat_official" ||
    props.platformId === "zhihu" ||
    props.platformId === "juejin" ||
    props.platformId === "csdn",
);

const viewportOptions = computed<SegmentedOption<"mobile" | "desktop">[]>(() => [
  { value: "mobile", label: t("spaces.publishing.preview.mobile"), icon: Smartphone },
  { value: "desktop", label: t("spaces.publishing.preview.desktop"), icon: Monitor },
]);

watch(
  () => props.platformId,
  (id) => {
    viewportMode.value = id === "wechat_official" || id === "xiaohongshu" ? "mobile" : "desktop";
  },
  { immediate: true },
);

let renderSeq = 0;

watch(
  [() => props.platformId, () => props.cardSlides, () => props.cardTemplateId, () => props.cardAspect],
  async ([platformId, slides, templateId, aspect]) => {
    const seq = ++renderSeq;
    if (platformId !== "xiaohongshu" || slides.length === 0) {
      cardPreviews.value = [];
      return;
    }
    const urls: string[] = [];
    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];
      if (!slide) continue;
      const rendered = await renderCardSlideToPng(slide, templateId, aspect, i, slides.length);
      if (seq !== renderSeq) return;
      urls.push(rendered.dataUrl);
    }
    cardPreviews.value = urls;
  },
  { deep: true, immediate: true },
);

const canDownloadCard = computed(
  () => props.platformId === "xiaohongshu" && cardPreviews.value.length > 0,
);

function downloadCurrentCard() {
  const safeIdx = Math.min(activeSlideIndex.value, cardPreviews.value.length - 1);
  const url = cardPreviews.value[safeIdx];
  if (!url) return;
  const link = document.createElement("a");
  link.href = url;
  link.download = `knovum-card-${String(safeIdx + 1).padStart(2, "0")}.png`;
  link.click();
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-surface-canvas">
    <div
      class="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider bg-surface-panel/95 px-4 backdrop-blur-md"
    >
      <div class="flex min-w-0 items-center gap-2">
        <SpacePublishPlatformMark :platform-id="platformId" class="size-4" />
        <span class="truncate text-caption font-medium text-fg-primary">
          {{ t(platformLabelKey(platformId)) }}
        </span>
        <span class="truncate text-caption-sm text-fg-tertiary">
          · {{ t("spaces.publishing.preview.livePreview") }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <button
          v-if="canDownloadCard"
          type="button"
          class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-caption-sm font-medium text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
          @click="downloadCurrentCard"
        >
          <Download class="size-3.5" :stroke-width="1.65" />
          <span>{{ t("spaces.publishing.preview.downloadPng") }}</span>
        </button>

        <UiSegmentedControl
          v-if="supportsViewportToggle"
          v-model="viewportMode"
          size="sm"
          icon-only
          :options="viewportOptions"
          :aria-label="t('spaces.publishing.preview.livePreview')"
        />
      </div>
    </div>

    <div class="preview-stage min-h-0 flex-1 overflow-y-auto px-6 py-7">
      <Transition name="preview-swap" mode="out-in">
        <PreviewWechatArticle
          v-if="platformId === 'wechat_official'"
          :key="`wechat-${viewportMode}`"
          :payload="payload"
          :assets="assets"
          :viewport-mode="viewportMode"
        />

        <PreviewXiaohongshuNote
          v-else-if="platformId === 'xiaohongshu'"
          key="xiaohongshu"
          v-model:active-slide-index="activeSlideIndex"
          :payload="payload"
          :assets="assets"
          :card-previews="cardPreviews"
          :card-aspect="cardAspect"
        />

        <PreviewXThread
          v-else-if="platformId === 'x'"
          key="x"
          v-model:focused-thread-index="focusedThreadIndex"
          :payload="payload"
          :assets="assets"
        />

        <PreviewZhihuArticle
          v-else-if="platformId === 'zhihu'"
          :key="`zhihu-${viewportMode}`"
          :payload="payload"
          :assets="assets"
          :viewport-mode="viewportMode"
        />

        <PreviewTechArticle
          v-else-if="platformId === 'juejin' || platformId === 'csdn'"
          :key="`${platformId}-${viewportMode}`"
          :platform-id="platformId"
          :payload="payload"
          :assets="assets"
          :viewport-mode="viewportMode"
        />

        <PreviewYoutubeCard
          v-else-if="platformId === 'youtube'"
          key="youtube"
          :payload="payload"
          :assets="assets"
        />

        <PreviewLinkedinReddit
          v-else
          :key="platformId"
          :platform-id="platformId"
          :payload="payload"
          :assets="assets"
        />
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.preview-stage {
  background-color: var(--color-surface-canvas);
  background-image: radial-gradient(
    color-mix(in srgb, var(--color-stroke-default) 70%, transparent) 1px,
    transparent 1px
  );
  background-size: 16px 16px;
}

.preview-swap-enter-active,
.preview-swap-leave-active {
  transition:
    opacity 150ms var(--ease-standard),
    transform 150ms var(--ease-standard);
}

.preview-swap-enter-from,
.preview-swap-leave-to {
  opacity: 0;
  transform: scale(0.988);
}

:deep(.publish-html-preview h1),
:deep(.publish-html-preview h2),
:deep(.publish-html-preview h3) {
  font-weight: 600;
  margin-top: 1.1em;
  margin-bottom: 0.45em;
}
:deep(.publish-html-preview p) {
  margin-bottom: 0.75em;
}
:deep(.publish-html-preview ul),
:deep(.publish-html-preview ol) {
  padding-left: 1.25em;
  margin-bottom: 0.75em;
}
:deep(.publish-html-preview pre) {
  overflow-x: auto;
  border-radius: 0.5rem;
  padding: 0.75rem;
  margin-bottom: 0.75rem;
}
</style>
