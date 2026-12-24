<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { renderCardSlideToPng, type RenderedVisualCard } from "../cards/card-renderer";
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

const { t } = useI18n();
const liveCardPreviews = ref<RenderedVisualCard[]>([]);
let renderTimer: ReturnType<typeof setTimeout> | undefined;

const spec = computed(() => getPlatformSpec(props.platformId));
const videoAsset = computed(() => props.assets.find(isVideoAsset));
const imageAssets = computed(() => props.assets.filter((a) => !isVideoAsset(a)));
const isMobilePreview = computed(
  () => props.platformId === "xiaohongshu" || props.platformId === "wechat_official",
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
    .filter((item): item is RenderedVisualCard => item !== null);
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
    renderTimer = setTimeout(renderCardsNow, 220);
  },
);

onBeforeUnmount(() => {
  if (renderTimer) clearTimeout(renderTimer);
});
</script>

<template>
  <section class="flex h-full min-h-0 flex-col bg-surface-panel">
    <div class="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider/70 px-4">
      <div class="flex min-w-0 items-center gap-1.5 text-caption font-medium text-fg-secondary">
        <SpacePublishPlatformMark :platform-id="platformId" class="size-3.5 shrink-0" />
        <span class="truncate">{{ t("spaces.publishing.preview.title") }}</span>
        <span class="text-fg-tertiary">·</span>
        <span class="truncate text-fg-tertiary">{{ t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]) }}</span>
      </div>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto px-5 py-6">
      <SpacePublishMobilePreview
        v-if="isMobilePreview"
        :platform-id="platformId"
        :payload="payload"
        :video-asset="videoAsset"
        :image-assets="imageAssets"
        :live-card-previews="liveCardPreviews"
      />
      <SpacePublishFeedPreview
        v-else
        :platform-id="platformId"
        :payload="payload"
        :video-asset="videoAsset"
        :image-assets="imageAssets"
      />
    </div>
  </section>
</template>
