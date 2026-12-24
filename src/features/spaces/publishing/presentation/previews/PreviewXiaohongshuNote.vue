<script setup lang="ts">
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  ImageOff,
  MessageCircle,
  Share2,
  Star,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { CardAspectRatio } from "../../../../../shared/contracts/generated/spaces/CardAspectRatio";
import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../../draft-state";
import PreviewPhoneChrome from "./PreviewPhoneChrome.vue";

const props = defineProps<{
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
  cardPreviews: readonly string[];
  cardAspect: CardAspectRatio;
}>();

const activeSlideIndex = defineModel<number>("activeSlideIndex", { required: true });

const { t } = useI18n();
const liked = ref(false);
const starred = ref(false);

const videoAsset = computed(() => props.assets.find(isVideoAsset) ?? null);
const carouselItems = computed<string[]>(() => {
  if (props.cardPreviews.length > 0) return [...props.cardPreviews];
  return props.assets.filter((a) => !isVideoAsset(a)).map((a) => toDesktopAssetUrl(a.assetPath));
});

const safeIndex = computed(() =>
  carouselItems.value.length > 0 ? Math.min(activeSlideIndex.value, carouselItems.value.length - 1) : 0,
);
const currentSlide = computed(() => carouselItems.value[safeIndex.value] ?? null);

const aspectClass = computed(() => {
  if (props.cardAspect === "ratio_4x5") return "aspect-[4/5]";
  if (props.cardAspect === "ratio_16x9") return "aspect-video";
  return "aspect-[3/4]";
});

function stepSlide(delta: number) {
  const len = carouselItems.value.length;
  if (len <= 1) return;
  activeSlideIndex.value = (safeIndex.value + delta + len) % len;
}
</script>

<template>
  <PreviewPhoneChrome width-class="w-[356px]">
    <div class="flex h-11 shrink-0 items-center justify-between border-b border-stroke-divider/60 px-3">
      <div class="flex min-w-0 items-center gap-2">
        <ChevronLeft class="size-4.5 shrink-0 text-fg-primary" :stroke-width="1.8" />
        <div
          class="grid size-7 shrink-0 place-items-center rounded-full bg-surface-inverse text-[11px] font-semibold text-fg-inverse"
        >
          K
        </div>
        <span class="truncate text-caption font-medium text-fg-primary">
          {{ t("spaces.publishing.preview.authorName") }}
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <span
          class="rounded-full border border-[#FF2442] px-3 py-0.5 text-[11px] font-medium text-[#FF2442]"
        >
          {{ t("spaces.publishing.preview.follow") }}
        </span>
        <Share2 class="size-4 text-fg-secondary" :stroke-width="1.65" />
      </div>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <div v-if="videoAsset" class="bg-black">
        <video
          :src="toDesktopAssetUrl(videoAsset.assetPath)"
          :poster="videoAsset.thumbnailPath ? toDesktopAssetUrl(videoAsset.thumbnailPath) : undefined"
          controls
          playsinline
          preload="metadata"
          class="max-h-[410px] w-full object-contain"
        />
      </div>

      <div v-else class="relative bg-surface-muted" :class="aspectClass">
        <img
          v-if="currentSlide"
          :src="currentSlide"
          alt="Xiaohongshu slide"
          class="size-full object-cover"
        />
        <div v-else class="flex size-full flex-col items-center justify-center gap-2 px-6 text-center text-fg-tertiary">
          <ImageOff class="size-7 opacity-45" :stroke-width="1.4" />
          <p class="text-caption">{{ t("spaces.publishing.validation.xiaohongshuNeedsImage") }}</p>
        </div>

        <span
          v-if="carouselItems.length > 1"
          class="absolute top-3 right-3 rounded-full bg-black/50 px-2 py-0.5 text-[10.5px] font-medium text-white tabular-nums backdrop-blur-xs"
        >
          {{ safeIndex + 1 }}/{{ carouselItems.length }}
        </span>

        <template v-if="carouselItems.length > 1">
          <button
            type="button"
            class="absolute top-1/2 left-2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white backdrop-blur-xs transition-colors hover:bg-black/60"
            @click="stepSlide(-1)"
          >
            <ChevronLeft class="size-4" :stroke-width="2" />
          </button>
          <button
            type="button"
            class="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white backdrop-blur-xs transition-colors hover:bg-black/60"
            @click="stepSlide(1)"
          >
            <ChevronRight class="size-4" :stroke-width="2" />
          </button>
        </template>
      </div>

      <div v-if="carouselItems.length > 1" class="flex items-center justify-center gap-1 pt-2.5">
        <button
          v-for="(_, i) in carouselItems"
          :key="i"
          type="button"
          class="h-1.5 rounded-full transition-all duration-150"
          :class="i === safeIndex ? 'w-3.5 bg-[#FF2442]' : 'w-1.5 bg-stroke-strong/45'"
          @click="activeSlideIndex = i"
        />
      </div>

      <div class="space-y-2.5 px-4 py-3.5">
        <h3 class="text-[16px] leading-snug font-semibold text-fg-primary">
          {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
        </h3>
        <p
          v-if="payload.plainText"
          class="whitespace-pre-line text-[14px] leading-[1.68] text-fg-primary/90"
        >
          {{ payload.plainText }}
        </p>
        <div v-else class="space-y-2 py-1">
          <div class="h-2.5 w-11/12 rounded-full bg-surface-muted" />
          <div class="h-2.5 w-3/4 rounded-full bg-surface-muted" />
        </div>
        <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5 pt-0.5">
          <span
            v-for="tag in payload.tags"
            :key="tag"
            class="text-[13px] text-[#13386C] dark:text-[#8AB4F8]"
          >
            #{{ tag }}
          </span>
        </div>
        <p class="pt-1 text-[11px] text-fg-tertiary">
          {{ t("spaces.publishing.preview.editedJustNow") }}
        </p>
      </div>
    </div>

    <div class="flex h-12 shrink-0 items-center justify-between gap-3 border-t border-stroke-divider bg-surface-raised px-3.5">
      <div class="flex h-8 flex-1 items-center rounded-full bg-surface-muted px-3.5 text-[12px] text-fg-tertiary">
        {{ t("spaces.publishing.preview.saySomething") }}
      </div>
      <div class="flex shrink-0 items-center gap-3.5 text-fg-primary">
        <button
          type="button"
          class="flex items-center gap-1 text-[12px] tabular-nums transition-colors"
          :class="liked ? 'text-[#FF2442]' : ''"
          @click="liked = !liked"
        >
          <Heart class="size-4.5" :stroke-width="1.7" :class="liked ? 'fill-[#FF2442]' : ''" />
          <span>{{ liked ? 129 : 128 }}</span>
        </button>
        <button
          type="button"
          class="flex items-center gap-1 text-[12px] tabular-nums transition-colors"
          :class="starred ? 'text-[#F5A623]' : ''"
          @click="starred = !starred"
        >
          <Star class="size-4.5" :stroke-width="1.7" :class="starred ? 'fill-[#F5A623]' : ''" />
          <span>{{ starred ? 65 : 64 }}</span>
        </button>
        <span class="flex items-center gap-1 text-[12px] tabular-nums text-fg-secondary">
          <MessageCircle class="size-4.5" :stroke-width="1.7" />
          <span>12</span>
        </span>
      </div>
    </div>
  </PreviewPhoneChrome>
</template>
