<script setup lang="ts">
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Share,
  Star,
  ThumbsUp,
  X,
} from "@lucide/vue";
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import type { RenderedVisualCard } from "../cards/card-renderer";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  platformId: SocialPlatformId;
  payload: PublishDispatchPayload;
  videoAsset: StagedPublishAsset | undefined;
  imageAssets: readonly StagedPublishAsset[];
  liveCardPreviews: readonly RenderedVisualCard[];
}>();

const { t } = useI18n();
const slideIndex = ref(0);

watch(
  () => [props.platformId, props.liveCardPreviews.length, props.imageAssets.length],
  () => {
    const total = props.liveCardPreviews.length || props.imageAssets.length;
    if (slideIndex.value >= total) slideIndex.value = Math.max(0, total - 1);
  },
);

function stepSlide(delta: number, total: number) {
  slideIndex.value = Math.min(Math.max(0, slideIndex.value + delta), Math.max(0, total - 1));
}
</script>

<template>
  <div
    v-if="platformId === 'xiaohongshu'"
    class="mx-auto w-full max-w-[356px] overflow-hidden rounded-[26px] border border-stroke-default bg-surface-raised shadow-panel"
  >
    <header class="flex h-11 items-center justify-between border-b border-stroke-divider/60 px-3.5">
      <div class="flex min-w-0 items-center gap-2">
        <ChevronLeft class="size-4 text-fg-secondary" :stroke-width="1.6" />
        <span
          class="grid size-6 shrink-0 place-items-center rounded-full bg-surface-inverse text-caption-sm font-semibold text-fg-inverse"
        >
          K
        </span>
        <span class="truncate text-caption font-medium text-fg-primary">Knovum</span>
      </div>
      <span
        class="rounded-full border border-stroke-default px-2.5 py-0.5 text-caption-sm font-medium text-fg-secondary"
      >
        {{ t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]) }}
      </span>
    </header>

    <div v-if="videoAsset" class="bg-surface-inverse">
      <video
        :src="toDesktopAssetUrl(videoAsset.assetPath)"
        :poster="videoAsset.thumbnailPath ? toDesktopAssetUrl(videoAsset.thumbnailPath) : undefined"
        controls
        playsinline
        class="max-h-88 w-full object-contain"
      />
    </div>

    <div
      v-else-if="liveCardPreviews.length > 0 || imageAssets.length > 0"
      class="group relative aspect-[3/4] w-full overflow-hidden bg-surface-muted"
    >
      <img
        :src="
          liveCardPreviews.length > 0
            ? liveCardPreviews[slideIndex]?.dataUrl
            : toDesktopAssetUrl(imageAssets[slideIndex]!.assetPath)
        "
        :alt="payload.title"
        class="size-full object-cover"
      />

      <template v-if="(liveCardPreviews.length || imageAssets.length) > 1">
        <span
          class="absolute top-3 right-3 rounded-full bg-surface-inverse/70 px-2 py-0.5 text-caption-sm font-medium text-fg-inverse tabular-nums backdrop-blur-xs"
        >
          {{ slideIndex + 1 }}/{{ liveCardPreviews.length || imageAssets.length }}
        </span>
        <button
          type="button"
          class="absolute top-1/2 left-2.5 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-surface-inverse/70 text-fg-inverse opacity-0 transition-opacity duration-120 group-hover:opacity-100 disabled:opacity-0"
          :disabled="slideIndex === 0"
          @click="stepSlide(-1, liveCardPreviews.length || imageAssets.length)"
        >
          <ChevronLeft class="size-4" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="absolute top-1/2 right-2.5 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-surface-inverse/70 text-fg-inverse opacity-0 transition-opacity duration-120 group-hover:opacity-100 disabled:opacity-0"
          :disabled="slideIndex >= (liveCardPreviews.length || imageAssets.length) - 1"
          @click="stepSlide(1, liveCardPreviews.length || imageAssets.length)"
        >
          <ChevronRight class="size-4" :stroke-width="1.8" />
        </button>
        <div class="absolute inset-x-0 bottom-3 flex justify-center gap-1">
          <button
            v-for="idx in liveCardPreviews.length || imageAssets.length"
            :key="idx"
            type="button"
            class="h-1.5 rounded-full transition-all"
            :class="slideIndex === idx - 1 ? 'w-4 bg-surface-raised' : 'w-1.5 bg-surface-raised/55'"
            @click="slideIndex = idx - 1"
          />
        </div>
      </template>
    </div>

    <div class="space-y-2.5 px-4 py-3.5">
      <h4 v-if="payload.title" class="text-[15px] leading-snug font-semibold text-fg-primary">
        {{ payload.title }}
      </h4>
      <p v-if="payload.plainText" class="text-body leading-[1.68] whitespace-pre-line text-fg-secondary">
        {{ payload.plainText }}
      </p>
      <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5 pt-0.5 text-caption text-fg-accent">
        <span v-for="tag in payload.tags" :key="tag">#{{ tag }}</span>
      </div>
    </div>

    <footer
      class="flex items-center justify-between gap-3 border-t border-stroke-divider/70 px-3.5 py-2.5 text-fg-tertiary"
    >
      <span class="h-7 flex-1 rounded-full bg-surface-muted px-3 text-caption-sm leading-7">
        {{ payload.title ? payload.title.slice(0, 12) : "..." }}
      </span>
      <div class="flex shrink-0 items-center gap-3">
        <Heart class="size-4" :stroke-width="1.5" />
        <Star class="size-4" :stroke-width="1.5" />
        <MessageCircle class="size-4" :stroke-width="1.5" />
      </div>
    </footer>
  </div>

  <article
    v-else
    class="mx-auto w-full max-w-[388px] overflow-hidden rounded-[22px] border border-stroke-default bg-surface-raised shadow-panel"
  >
    <header class="flex h-10 items-center justify-between border-b border-stroke-divider/70 px-3.5">
      <X class="size-3.5 text-fg-tertiary" :stroke-width="1.6" />
      <span class="inline-flex items-center gap-1.5 text-caption font-medium text-fg-secondary">
        <SpacePublishPlatformMark :platform-id="platformId" class="size-3.5" />
        <span>{{ t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]) }}</span>
      </span>
      <MoreHorizontal class="size-4 text-fg-tertiary" :stroke-width="1.6" />
    </header>

    <div class="px-5 pt-5 pb-4">
      <h2 v-if="payload.title" class="text-[19px] leading-snug font-semibold tracking-title text-fg-primary">
        {{ payload.title }}
      </h2>
      <div class="mt-2.5 flex items-center gap-2 text-caption-sm text-fg-tertiary">
        <span class="font-medium text-fg-accent">Knovum</span>
        <span>·</span>
        <span>{{ t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]) }}</span>
      </div>
      <p
        v-if="payload.digest"
        class="mt-3.5 rounded-lg bg-surface-muted/80 px-3.5 py-2.5 text-caption leading-relaxed text-fg-secondary"
      >
        {{ payload.digest }}
      </p>

      <div class="publish-html-preview mt-4" v-html="payload.bodyHtml" />

      <div
        v-if="payload.tags.length > 0"
        class="mt-5 flex flex-wrap gap-1.5 border-t border-stroke-divider pt-3"
      >
        <span
          v-for="tag in payload.tags"
          :key="tag"
          class="rounded-full bg-surface-muted px-2.5 py-0.5 text-caption-sm text-fg-secondary"
        >
          #{{ tag }}
        </span>
      </div>
    </div>

    <footer
      class="flex items-center justify-end gap-4 border-t border-stroke-divider/70 px-5 py-2.5 text-fg-tertiary"
    >
      <ThumbsUp class="size-3.5" :stroke-width="1.5" />
      <Star class="size-3.5" :stroke-width="1.5" />
      <Share class="size-3.5" :stroke-width="1.5" />
    </footer>
  </article>
</template>
