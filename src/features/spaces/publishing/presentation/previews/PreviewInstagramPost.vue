<script setup lang="ts">
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  ImageOff,
  MessageCircle,
  MoreHorizontal,
  Send,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../../draft-state";
import { useAdaptiveImageRatio } from "./media-aspect";
import { PREVIEW_BRAND_COLORS } from "./platform-brand-palette";
import PreviewPhoneChrome from "./PreviewPhoneChrome.vue";

const props = defineProps<{
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
}>();

const { t } = useI18n();
const slideIdx = ref(0);
const liked = ref(false);
const saved = ref(false);
const { recordImageLoad, resolveAspectStyle } = useAdaptiveImageRatio();

const videoAsset = computed(() => props.assets.find(isVideoAsset) ?? null);
const imageAssets = computed(() => props.assets.filter((a) => !isVideoAsset(a)).slice(0, 10));
const safeIdx = computed(() =>
  imageAssets.value.length > 0 ? Math.min(slideIdx.value, imageAssets.value.length - 1) : 0,
);
const currentImage = computed(() => imageAssets.value[safeIdx.value] ?? null);

const mediaStyle = computed(() =>
  resolveAspectStyle("instagram", currentImage.value?.assetId ?? "ig-0", {
    width: currentImage.value?.width ?? null,
    height: currentImage.value?.height ?? null,
  }),
);

function step(delta: number) {
  const len = imageAssets.value.length;
  if (len <= 1) return;
  slideIdx.value = (safeIdx.value + delta + len) % len;
}
</script>

<template>
  <PreviewPhoneChrome width-class="w-[356px]">
    <div class="flex h-11 shrink-0 items-center justify-between border-b border-stroke-divider/50 px-3.5">
      <div class="flex min-w-0 items-center gap-2.5">
        <div
          class="rounded-full p-[1.5px]"
          :style="{ backgroundImage: PREVIEW_BRAND_COLORS.instagram.storyGradient }"
        >
          <div
            class="grid size-7 place-items-center rounded-full bg-surface-inverse text-[10.5px] font-semibold text-fg-inverse ring-1 ring-surface-document"
          >
            K
          </div>
        </div>
        <span class="truncate text-[13px] font-semibold text-fg-primary">knovum</span>
      </div>
      <MoreHorizontal class="size-4.5 text-fg-primary" :stroke-width="1.75" />
    </div>

    <div class="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto [&::-webkit-scrollbar]:hidden">
      <div v-if="videoAsset" class="bg-black">
        <video
          :src="toDesktopAssetUrl(videoAsset.assetPath)"
          :poster="videoAsset.thumbnailPath ? toDesktopAssetUrl(videoAsset.thumbnailPath) : undefined"
          controls
          playsinline
          preload="metadata"
          class="max-h-[420px] w-full object-contain"
        />
      </div>

      <div v-else class="group relative w-full overflow-hidden bg-surface-muted" :style="mediaStyle">
        <img
          v-if="currentImage"
          :src="toDesktopAssetUrl(currentImage.assetPath)"
          :alt="currentImage.fileName"
          class="size-full object-cover"
          @load="recordImageLoad(currentImage.assetId, $event)"
        />
        <div v-else class="flex size-full flex-col items-center justify-center gap-1.5 text-fg-tertiary">
          <ImageOff class="size-7 opacity-45" :stroke-width="1.4" />
          <span class="text-caption-sm">4:5 / 1:1 / 1.91:1</span>
        </div>

        <span
          v-if="imageAssets.length > 1"
          class="absolute top-2.5 right-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] font-medium text-white tabular-nums"
        >
          {{ safeIdx + 1 }}/{{ imageAssets.length }}
        </span>

        <template v-if="imageAssets.length > 1">
          <button
            type="button"
            class="absolute top-1/2 left-2 grid size-6.5 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100"
            @click="step(-1)"
          >
            <ChevronLeft class="size-3.5" :stroke-width="2" />
          </button>
          <button
            type="button"
            class="absolute top-1/2 right-2 grid size-6.5 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100"
            @click="step(1)"
          >
            <ChevronRight class="size-3.5" :stroke-width="2" />
          </button>
        </template>
      </div>

      <div class="flex items-center justify-between px-3.5 pt-2.5 pb-1.5">
        <div class="flex items-center gap-3.5">
          <button type="button" @click="liked = !liked">
            <Heart
              class="size-5 transition-colors"
              :class="liked ? '' : 'text-fg-primary'"
              :style="
                liked
                  ? { color: PREVIEW_BRAND_COLORS.instagram.like, fill: PREVIEW_BRAND_COLORS.instagram.like }
                  : undefined
              "
              :stroke-width="1.7"
            />
          </button>
          <MessageCircle class="size-5 text-fg-primary" :stroke-width="1.7" />
          <Send class="size-5 text-fg-primary" :stroke-width="1.7" />
        </div>

        <div v-if="imageAssets.length > 1" class="flex items-center gap-1">
          <span
            v-for="(_, i) in imageAssets"
            :key="i"
            class="size-1.5 rounded-full"
            :class="i === safeIdx ? '' : 'bg-stroke-strong'"
            :style="i === safeIdx ? { backgroundColor: PREVIEW_BRAND_COLORS.instagram.dot } : undefined"
          />
        </div>

        <button type="button" @click="saved = !saved">
          <Bookmark class="size-5 text-fg-primary" :class="saved ? 'fill-current' : ''" :stroke-width="1.7" />
        </button>
      </div>

      <div class="space-y-1.5 px-3.5 pb-4 text-[13px] leading-[1.52]">
        <p class="whitespace-pre-line text-fg-primary">
          <span class="mr-1.5 font-semibold">knovum</span>
          <span>{{ payload.plainText || t("spaces.publishing.preview.emptyBodyHint") }}</span>
        </p>
        <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5">
          <span v-for="tag in payload.tags" :key="tag" class="text-fg-accent"> #{{ tag }} </span>
        </div>
        <p class="pt-0.5 text-[10.5px] text-fg-tertiary uppercase">
          {{ t("spaces.publishing.preview.justNow") }}
        </p>
      </div>
    </div>
  </PreviewPhoneChrome>
</template>
