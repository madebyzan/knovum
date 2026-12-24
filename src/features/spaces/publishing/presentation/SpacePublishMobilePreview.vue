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
} from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import type { RenderedCardSlide } from "../cards/card-renderer";

const props = defineProps<{
  platformId: SocialPlatformId;
  viewportMode: "mobile" | "desktop";
  payload: PublishDispatchPayload;
  videoAsset: StagedPublishAsset | undefined;
  imageAssets: readonly StagedPublishAsset[];
  liveCardPreviews: readonly RenderedCardSlide[];
}>();

const slideIndex = defineModel<number>("slideIndex", { default: 0 });

const { t } = useI18n();
const liked = ref(false);
const starred = ref(false);

const mediaCount = computed(() => props.liveCardPreviews.length || props.imageAssets.length);
const activeMediaSrc = computed(() => {
  if (props.liveCardPreviews.length > 0) {
    return props.liveCardPreviews[slideIndex.value]?.dataUrl ?? props.liveCardPreviews[0]?.dataUrl;
  }
  const asset = props.imageAssets[slideIndex.value] ?? props.imageAssets[0];
  return asset ? toDesktopAssetUrl(asset.assetPath) : "";
});

watch(
  () => [props.platformId, mediaCount.value],
  () => {
    if (slideIndex.value >= mediaCount.value) {
      slideIndex.value = Math.max(0, mediaCount.value - 1);
    }
  },
);

function stepSlide(delta: number) {
  slideIndex.value = Math.min(Math.max(0, slideIndex.value + delta), Math.max(0, mediaCount.value - 1));
}
</script>

<template>
  <div
    v-if="platformId === 'xiaohongshu'"
    class="mx-auto flex h-[640px] max-h-full w-full max-w-[352px] flex-col overflow-hidden rounded-[34px] border border-stroke-strong bg-surface-raised shadow-dialog"
  >
    <div class="flex h-8 shrink-0 items-center justify-between px-6 pt-1 text-[11px] font-semibold text-fg-primary select-none">
      <span class="tabular-nums">9:41</span>
      <div class="flex items-center gap-1.5 text-fg-primary">
        <svg viewBox="0 0 16 11" class="h-2.5 w-3.5 fill-current" aria-hidden="true">
          <rect x="0" y="7" width="2.4" height="4" rx="0.7" />
          <rect x="3.8" y="5" width="2.4" height="6" rx="0.7" />
          <rect x="7.6" y="2.6" width="2.4" height="8.4" rx="0.7" />
          <rect x="11.4" y="0.4" width="2.4" height="10.6" rx="0.7" />
        </svg>
        <svg viewBox="0 0 22 11" class="h-2.5 w-5" aria-hidden="true">
          <rect x="0.7" y="0.7" width="18" height="9.6" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45" />
          <rect x="2.4" y="2.4" width="14.6" height="6.2" rx="1.4" fill="currentColor" />
          <rect x="19.6" y="3.6" width="1.6" height="3.8" rx="0.8" fill="currentColor" opacity="0.45" />
        </svg>
      </div>
    </div>

    <header class="flex h-10 shrink-0 items-center justify-between border-b border-stroke-divider px-3">
      <div class="flex min-w-0 items-center gap-2">
        <ChevronLeft class="size-4.5 shrink-0 text-fg-primary" :stroke-width="1.8" />
        <span class="grid size-6 shrink-0 place-items-center rounded-full bg-fg-primary text-[11px] font-semibold text-fg-inverse">
          K
        </span>
        <span class="truncate text-caption font-medium text-fg-primary">Knovum</span>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <span class="rounded-full bg-[#FF2442] px-2.5 py-0.5 text-[11px] font-medium text-white">
          {{ t("spaces.publishing.preview.follow") }}
        </span>
        <Share class="size-4 text-fg-secondary" :stroke-width="1.6" />
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto">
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
        v-else-if="mediaCount > 0"
        class="group relative aspect-[3/4] w-full overflow-hidden bg-surface-muted"
      >
        <img :src="activeMediaSrc" :alt="payload.title" class="size-full object-cover" />

        <template v-if="mediaCount > 1">
          <span
            class="absolute top-3 right-3 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums backdrop-blur-xs"
          >
            {{ slideIndex + 1 }}/{{ mediaCount }}
          </span>
          <button
            type="button"
            class="absolute top-1/2 left-2.5 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 disabled:opacity-0"
            :disabled="slideIndex === 0"
            @click="stepSlide(-1)"
          >
            <ChevronLeft class="size-4" :stroke-width="2" />
          </button>
          <button
            type="button"
            class="absolute top-1/2 right-2.5 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 disabled:opacity-0"
            :disabled="slideIndex >= mediaCount - 1"
            @click="stepSlide(1)"
          >
            <ChevronRight class="size-4" :stroke-width="2" />
          </button>
          <div class="absolute inset-x-0 bottom-3 flex justify-center gap-1">
            <button
              v-for="idx in mediaCount"
              :key="idx"
              type="button"
              class="h-1.5 rounded-full transition-all duration-150"
              :class="slideIndex === idx - 1 ? 'w-4 bg-[#FF2442]' : 'w-1.5 bg-white/70'"
              @click="slideIndex = idx - 1"
            />
          </div>
        </template>
      </div>

      <div class="space-y-2.5 px-4 py-3.5">
        <h4 v-if="payload.title" class="text-[15px] leading-snug font-semibold text-fg-primary">
          {{ payload.title }}
        </h4>
        <p v-if="payload.plainText" class="text-body leading-[1.7] whitespace-pre-line text-fg-secondary">
          {{ payload.plainText }}
        </p>
        <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5 pt-0.5 text-caption text-[#13386C] dark:text-fg-accent">
          <span v-for="tag in payload.tags" :key="tag">#{{ tag }}</span>
        </div>
      </div>
    </div>

    <footer
      class="flex shrink-0 items-center justify-between gap-3 border-t border-stroke-divider bg-surface-raised px-3.5 py-2.5 text-fg-secondary"
    >
      <span class="h-7 flex-1 truncate rounded-full bg-surface-muted px-3 text-caption-sm leading-7 text-fg-tertiary">
        {{ t("spaces.publishing.preview.commentPlaceholder") }}
      </span>
      <div class="flex shrink-0 items-center gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-1 transition-transform active:scale-90"
          :class="liked ? 'text-[#FF2442]' : 'text-fg-secondary hover:text-fg-primary'"
          @click="liked = !liked"
        >
          <Heart class="size-4" :fill="liked ? 'currentColor' : 'none'" :stroke-width="1.7" />
          <span class="text-caption-sm tabular-nums">{{ liked ? 129 : 128 }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 transition-transform active:scale-90"
          :class="starred ? 'text-amber-500' : 'text-fg-secondary hover:text-fg-primary'"
          @click="starred = !starred"
        >
          <Star class="size-4" :fill="starred ? 'currentColor' : 'none'" :stroke-width="1.7" />
          <span class="text-caption-sm tabular-nums">{{ starred ? 65 : 64 }}</span>
        </button>
        <MessageCircle class="size-4 text-fg-secondary" :stroke-width="1.65" />
      </div>
    </footer>
  </div>

  <article
    v-else
    class="mx-auto flex w-full flex-col overflow-hidden border border-stroke-strong bg-surface-raised shadow-dialog transition-all duration-200"
    :class="
      viewportMode === 'desktop'
        ? 'max-w-[540px] rounded-2xl'
        : 'h-[640px] max-h-full max-w-[368px] rounded-[34px]'
    "
  >
    <div
      v-if="viewportMode === 'mobile'"
      class="flex h-8 shrink-0 items-center justify-between px-6 pt-1 text-[11px] font-semibold text-fg-primary select-none"
    >
      <span class="tabular-nums">9:41</span>
      <span class="text-caption-sm font-medium text-fg-tertiary">Knovum</span>
      <span class="size-4" />
    </div>

    <header class="flex h-10 shrink-0 items-center justify-between border-b border-stroke-divider px-4">
      <ChevronLeft class="size-4 text-fg-secondary" :stroke-width="1.7" />
      <span class="text-caption font-medium text-fg-primary">Knovum</span>
      <MoreHorizontal class="size-4 text-fg-secondary" :stroke-width="1.7" />
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-5 py-5">
      <h2 v-if="payload.title" class="text-[20px] leading-snug font-semibold tracking-title text-fg-primary">
        {{ payload.title }}
      </h2>
      <div class="mt-2.5 flex items-center gap-2 text-caption-sm text-fg-tertiary">
        <span class="rounded border border-stroke-default px-1.5 py-px text-[10px] text-fg-secondary">
          {{ t("spaces.publishing.preview.original") }}
        </span>
        <span class="font-medium text-[#576B95] dark:text-fg-accent">Knovum</span>
        <span class="tabular-nums">Today</span>
      </div>
      <p
        v-if="payload.digest"
        class="mt-3.5 rounded-lg bg-surface-muted/85 px-3.5 py-2.5 text-caption leading-relaxed text-fg-secondary"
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
          class="rounded-md bg-surface-muted px-2 py-0.5 text-caption-sm text-fg-secondary"
        >
          #{{ tag }}
        </span>
      </div>
    </div>

    <footer
      class="flex shrink-0 items-center justify-between border-t border-stroke-divider bg-surface-raised px-5 py-2.5 text-caption-sm text-fg-tertiary"
    >
      <span>{{ t("spaces.publishing.preview.commentPlaceholder") }}</span>
      <div class="flex items-center gap-4">
        <ThumbsUp class="size-3.5" :stroke-width="1.6" />
        <Star class="size-3.5" :stroke-width="1.6" />
        <Share class="size-3.5" :stroke-width="1.6" />
      </div>
    </footer>
  </article>
</template>
