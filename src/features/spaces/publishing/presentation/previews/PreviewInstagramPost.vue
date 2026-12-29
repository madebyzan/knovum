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
import PreviewAuthorAvatar from "./PreviewAuthorAvatar.vue";
import PreviewPhoneChrome from "./PreviewPhoneChrome.vue";
import PreviewPhoneVideoStage from "./PreviewPhoneVideoStage.vue";
import { usePreviewAuthor } from "./use-preview-author";

const props = defineProps<{
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
}>();

const slideIdx = defineModel<number>("activeSlideIndex", { default: 0 });
const { t } = useI18n();
const author = usePreviewAuthor();
const liked = ref(false);
const saved = ref(false);
const { recordImageLoad, resolveAspectStyle } = useAdaptiveImageRatio();

const videoAsset = computed(() => props.assets.find(isVideoAsset) ?? null);
const imageAssets = computed(() => props.assets.filter((a) => !isVideoAsset(a)).slice(0, 10));
const coverImage = computed(() => imageAssets.value[0] ?? null);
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
  <!-- Instagram Reels (immersive dark player when video is attached) -->
  <PreviewPhoneChrome v-if="videoAsset" width-class="w-[356px]" variant="dark">
    <div class="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black text-white">
      <PreviewPhoneVideoStage :video-asset="videoAsset" :cover-image="coverImage" />

      <div
        class="pointer-events-none absolute inset-x-0 top-0 flex h-11 items-center justify-between bg-gradient-to-b from-black/65 to-transparent px-4"
      >
        <span class="text-[15px] font-semibold tracking-tight text-white">Reels</span>
        <MoreHorizontal class="size-5 text-white/90" :stroke-width="1.75" />
      </div>

      <div class="absolute right-3 bottom-16 z-10 flex flex-col items-center gap-4 text-white">
        <button type="button" :aria-label="t('spaces.publishing.preview.like')" @click="liked = !liked">
          <Heart
            class="size-6 drop-shadow transition-colors"
            :style="
              liked
                ? { color: PREVIEW_BRAND_COLORS.instagram.like, fill: PREVIEW_BRAND_COLORS.instagram.like }
                : undefined
            "
            :stroke-width="1.75"
          />
        </button>
        <MessageCircle class="size-6 drop-shadow" :stroke-width="1.75" />
        <Send class="size-5.5 drop-shadow" :stroke-width="1.75" />
        <button type="button" :aria-label="t('spaces.publishing.preview.collect')" @click="saved = !saved">
          <Bookmark class="size-5.5 drop-shadow" :class="saved ? 'fill-current' : ''" :stroke-width="1.75" />
        </button>
      </div>

      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-10 pr-14 pb-4"
      >
        <div class="flex items-center gap-2">
          <PreviewAuthorAvatar
            size-class="size-7 ring-1 ring-white/50"
            fallback-class="bg-white/15 text-white"
            text-class="text-[10.5px] font-semibold"
          />
          <span class="truncate text-[13px] font-semibold text-white">{{ author.handle.value }}</span>
          <span class="rounded-md border border-white/45 px-2 py-px text-[11px] font-medium text-white">
            {{ t("spaces.publishing.preview.follow") }}
          </span>
        </div>
        <p class="mt-2 line-clamp-2 text-[12.5px] leading-[1.5] text-white/90">
          {{ payload.plainText || t("spaces.publishing.preview.emptyBodyHint") }}
        </p>
        <div v-if="payload.tags.length > 0" class="mt-1 flex flex-wrap gap-1.5">
          <span v-for="tag in payload.tags.slice(0, 6)" :key="tag" class="text-[11.5px] text-white/80">
            #{{ tag }}
          </span>
        </div>
      </div>
    </div>
  </PreviewPhoneChrome>

  <!-- Instagram Photo / Carousel Post -->
  <PreviewPhoneChrome v-else width-class="w-[356px]">
    <div class="flex h-11 shrink-0 items-center justify-between border-b border-stroke-divider/50 px-3.5">
      <div class="flex min-w-0 items-center gap-2.5">
        <div
          class="rounded-full p-[1.5px]"
          :style="{ backgroundImage: PREVIEW_BRAND_COLORS.instagram.storyGradient }"
        >
          <PreviewAuthorAvatar
            size-class="size-7 ring-1 ring-surface-document"
            text-class="text-[10.5px] font-semibold"
          />
        </div>
        <span class="truncate text-[13px] font-semibold text-fg-primary">{{ author.handle.value }}</span>
      </div>
      <MoreHorizontal class="size-4.5 text-fg-primary" :stroke-width="1.75" />
    </div>

    <div
      class="min-h-0 flex-1 [scrollbar-width:none] overflow-x-hidden overflow-y-auto [&::-webkit-scrollbar]:hidden"
    >
      <div
        class="group relative w-full overflow-hidden"
        :class="currentImage?.kind === 'rendered_card' ? 'bg-surface-raised p-2' : 'bg-surface-muted'"
        :style="mediaStyle"
      >
        <img
          v-if="currentImage"
          :src="toDesktopAssetUrl(currentImage.assetPath)"
          :alt="currentImage.fileName"
          class="size-full"
          :class="currentImage.kind === 'rendered_card' ? 'object-contain' : 'object-cover'"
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
            :aria-label="t('common.back')"
            class="absolute top-1/2 left-2 grid size-6.5 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            @click="step(-1)"
          >
            <ChevronLeft class="size-3.5" :stroke-width="2" />
          </button>
          <button
            type="button"
            :aria-label="t('spaces.publishing.browser.forward')"
            class="absolute top-1/2 right-2 grid size-6.5 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            @click="step(1)"
          >
            <ChevronRight class="size-3.5" :stroke-width="2" />
          </button>
        </template>
      </div>

      <div class="flex items-center justify-between px-3.5 pt-2.5 pb-1.5">
        <div class="flex items-center gap-3.5">
          <button type="button" :aria-label="t('spaces.publishing.preview.like')" @click="liked = !liked">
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

        <button type="button" :aria-label="t('spaces.publishing.preview.collect')" @click="saved = !saved">
          <Bookmark class="size-5 text-fg-primary" :class="saved ? 'fill-current' : ''" :stroke-width="1.7" />
        </button>
      </div>

      <div class="space-y-1.5 px-3.5 pb-4 text-[13px] leading-[1.52]">
        <p class="break-words whitespace-pre-line text-fg-primary">
          <span class="mr-1.5 font-semibold">{{ author.handle.value }}</span>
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
