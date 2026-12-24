<script setup lang="ts">
import { Download, Monitor, Smartphone } from "@lucide/vue";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import UiButton from "../../../../shared/ui/UiButton.vue";
import { renderCardSlideToPng, type RenderedCardSlide } from "../cards/card-renderer";
import { getPlatformSpec } from "../destinations/catalog";
import { isVideoAsset, type PlatformDraftState } from "../draft-state";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import SpacePublishFeedPreview from "./SpacePublishFeedPreview.vue";
import SpacePublishMobilePreview from "./SpacePublishMobilePreview.vue";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  platformId: SocialPlatformId;
  draft: PlatformDraftState;
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
}>();

const activeCardSlideIndex = defineModel<number>("activeCardSlideIndex", { default: 0 });
const focusedThreadIndex = defineModel<number>("focusedThreadIndex", { default: 0 });

const { t } = useI18n();
const liveCardPreviews = ref<RenderedCardSlide[]>([]);
const viewportMode = ref<"mobile" | "desktop">("mobile");
let renderTimer: ReturnType<typeof setTimeout> | undefined;

const spec = computed(() => getPlatformSpec(props.platformId));
const videoAsset = computed(() => props.assets.find(isVideoAsset));
const imageAssets = computed(() => props.assets.filter((a) => !isVideoAsset(a)));
const isMobilePreview = computed(
  () => props.platformId === "xiaohongshu" || props.platformId === "wechat_official",
);
const supportsViewportToggle = computed(
  () =>
    props.platformId === "wechat_official" ||
    props.platformId === "zhihu" ||
    props.platformId === "juejin" ||
    props.platformId === "csdn",
);
const activeCardPng = computed(() => liveCardPreviews.value[activeCardSlideIndex.value]);

watch(
  () => props.platformId,
  (id) => {
    viewportMode.value = id === "wechat_official" || id === "xiaohongshu" ? "mobile" : "desktop";
  },
  { immediate: true },
);

function renderCardsNow() {
  if (!spec.value.supportsCards || props.draft.cardSlides.length === 0) {
    liveCardPreviews.value = [];
    return;
  }
  liveCardPreviews.value = props.draft.cardSlides
    .map((slide, index) =>
      renderCardSlideToPng({
        slide,
        index,
        total: props.draft.cardSlides.length,
        templateId: props.draft.cardTemplateId,
        aspect: props.draft.cardAspect,
      }),
    )
    .filter((item): item is RenderedCardSlide => item !== null);
}

watch(
  () => [props.platformId, props.draft.cardTemplateId, props.draft.cardAspect, props.draft.cardSlides.length],
  () => {
    if (renderTimer) clearTimeout(renderTimer);
    renderCardsNow();
  },
  { immediate: true },
);

watch(
  () =>
    props.draft.cardSlides
      .map((s) => `${s.id}:${s.heading}:${s.bullets.join("\u001f")}:${s.footer}`)
      .join("\u001e"),
  () => {
    if (!spec.value.supportsCards || props.draft.cardSlides.length === 0) return;
    if (renderTimer) clearTimeout(renderTimer);
    renderTimer = setTimeout(renderCardsNow, 200);
  },
);

onBeforeUnmount(() => {
  if (renderTimer) clearTimeout(renderTimer);
});

function downloadCurrentCardPng() {
  const card = activeCardPng.value;
  if (!card) return;
  const link = document.createElement("a");
  link.href = card.dataUrl;
  link.download = card.fileName;
  link.click();
}
</script>

<template>
  <section class="flex h-full min-h-0 flex-col bg-surface-muted/65">
    <div
      class="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider bg-surface-panel/90 px-4 backdrop-blur-sm"
    >
      <div class="flex min-w-0 items-center gap-1.5 text-caption font-medium text-fg-secondary">
        <SpacePublishPlatformMark :platform-id="platformId" class="size-3.5 shrink-0" />
        <span class="truncate">{{ t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]) }}</span>
        <span class="text-fg-tertiary">·</span>
        <span class="truncate text-fg-tertiary">{{ t("spaces.publishing.preview.title") }}</span>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <UiButton
          v-if="platformId === 'xiaohongshu' && activeCardPng"
          size="sm"
          variant="ghost"
          @click="downloadCurrentCardPng"
        >
          <Download class="size-3.5" :stroke-width="1.6" />
          <span>{{ t("spaces.publishing.cards.downloadPng") }}</span>
        </UiButton>

        <div
          v-else-if="supportsViewportToggle"
          class="inline-flex items-center rounded-md bg-surface-control p-0.5"
        >
          <button
            type="button"
            class="inline-flex h-6 items-center gap-1 rounded px-2 text-caption-sm font-medium transition-all duration-150"
            :class="
              viewportMode === 'mobile'
                ? 'bg-surface-raised text-fg-primary shadow-control'
                : 'text-fg-tertiary hover:text-fg-primary'
            "
            :title="t('spaces.publishing.preview.mobile')"
            @click="viewportMode = 'mobile'"
          >
            <Smartphone class="size-3" :stroke-width="1.65" />
          </button>
          <button
            type="button"
            class="inline-flex h-6 items-center gap-1 rounded px-2 text-caption-sm font-medium transition-all duration-150"
            :class="
              viewportMode === 'desktop'
                ? 'bg-surface-raised text-fg-primary shadow-control'
                : 'text-fg-tertiary hover:text-fg-primary'
            "
            :title="t('spaces.publishing.preview.desktop')"
            @click="viewportMode = 'desktop'"
          >
            <Monitor class="size-3" :stroke-width="1.65" />
          </button>
        </div>
      </div>
    </div>

    <div class="publish-preview-stage min-h-0 flex-1 overflow-y-auto px-5 py-6">
      <Transition name="preview-swap" mode="out-in">
        <SpacePublishMobilePreview
          v-if="isMobilePreview"
          :key="`${platformId}-${viewportMode}`"
          v-model:slide-index="activeCardSlideIndex"
          :platform-id="platformId"
          :viewport-mode="viewportMode"
          :payload="payload"
          :video-asset="videoAsset"
          :image-assets="imageAssets"
          :live-card-previews="liveCardPreviews"
        />
        <SpacePublishFeedPreview
          v-else
          :key="`${platformId}-${viewportMode}`"
          v-model:focused-thread-index="focusedThreadIndex"
          :platform-id="platformId"
          :viewport-mode="viewportMode"
          :payload="payload"
          :video-asset="videoAsset"
          :image-assets="imageAssets"
        />
      </Transition>
    </div>
  </section>
</template>

<style scoped>
.publish-preview-stage {
  background-image: radial-gradient(var(--color-stroke-default) 1px, transparent 1px);
  background-size: 16px 16px;
}

.preview-swap-enter-active,
.preview-swap-leave-active {
  transition:
    opacity 160ms var(--ease-standard),
    transform 160ms var(--ease-standard);
}
.preview-swap-enter-from {
  opacity: 0;
  transform: translateY(6px) scale(0.992);
}
.preview-swap-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.992);
}
</style>
