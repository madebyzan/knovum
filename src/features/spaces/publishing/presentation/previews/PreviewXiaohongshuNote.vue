<script setup lang="ts">
import { ChevronLeft, ChevronRight, Heart, ImageOff, MessageCircle, Pencil, Share2, Star } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import type { VisualCardAspectId } from "../../cards/card-templates";
import { isVideoAsset } from "../../draft-state";
import { useAdaptiveImageRatio } from "./media-aspect";
import { PREVIEW_BRAND_COLORS } from "./platform-brand-palette";
import PreviewPhoneChrome from "./PreviewPhoneChrome.vue";
import PreviewXiaohongshuFeed from "./PreviewXiaohongshuFeed.vue";

const props = defineProps<{
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
  cardPreviews: readonly string[];
  cardAspect: VisualCardAspectId;
}>();

const activeSlideIndex = defineModel<number>("activeSlideIndex", { required: true });

const { t } = useI18n();
const mode = ref<"note" | "cover">("note");
const liked = ref(false);
const starred = ref(false);
const { recordImageLoad, resolveAspectStyle } = useAdaptiveImageRatio();

const videoAsset = computed(() => props.assets.find(isVideoAsset) ?? null);
const imageAssets = computed(() => props.assets.filter((a) => !isVideoAsset(a)));
const carouselItems = computed<string[]>(() => {
  if (props.cardPreviews.length > 0) return [...props.cardPreviews];
  return imageAssets.value.map((a) => toDesktopAssetUrl(a.assetPath));
});

const safeIndex = computed(() =>
  carouselItems.value.length > 0 ? Math.min(activeSlideIndex.value, carouselItems.value.length - 1) : 0,
);
const currentSlide = computed(() => carouselItems.value[safeIndex.value] ?? null);
const coverSlide = computed(() => carouselItems.value[0] ?? null);

function aspectFor(index: number, kind: "detail" | "cover"): Record<string, string> {
  if (props.cardPreviews.length > 0) {
    const map: Record<VisualCardAspectId, string> = { "3:4": "3 / 4", "4:5": "4 / 5", "16:9": "16 / 9" };
    return { aspectRatio: map[props.cardAspect] };
  }
  const asset = imageAssets.value[index];
  return resolveAspectStyle("xiaohongshu", asset?.assetId ?? `slide-${index}`, {
    width: asset?.width ?? null,
    height: asset?.height ?? null,
    mode: kind,
  });
}

const detailMediaStyle = computed(() => aspectFor(safeIndex.value, "detail"));
const coverMediaStyle = computed(() => aspectFor(0, "cover"));

function stepSlide(delta: number) {
  const len = carouselItems.value.length;
  if (len <= 1) return;
  activeSlideIndex.value = (safeIndex.value + delta + len) % len;
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-[360px] flex-col items-center gap-3.5">
    <div
      class="inline-grid w-full max-w-[300px] grid-cols-2 rounded-full bg-surface-control/90 p-1 text-caption"
    >
      <button
        type="button"
        class="h-7.5 rounded-full transition-colors duration-150"
        :class="
          mode === 'note'
            ? 'bg-surface-raised font-medium text-fg-primary shadow-control'
            : 'text-fg-tertiary hover:text-fg-secondary'
        "
        @click="mode = 'note'"
      >
        {{ t("spaces.publishing.preview.notePreview") }}
      </button>
      <button
        type="button"
        class="h-7.5 rounded-full transition-colors duration-150"
        :class="
          mode === 'cover'
            ? 'bg-surface-raised font-medium text-fg-primary shadow-control'
            : 'text-fg-tertiary hover:text-fg-secondary'
        "
        @click="mode = 'cover'"
      >
        {{ t("spaces.publishing.preview.coverPreview") }}
      </button>
    </div>

    <PreviewPhoneChrome width-class="w-[356px]">
      <PreviewXiaohongshuFeed
        v-if="mode === 'cover'"
        :cover-src="coverSlide"
        :cover-style="coverMediaStyle"
        :title="payload.title"
        @image-load="recordImageLoad(imageAssets[0]?.assetId ?? 'slide-0', $event)"
      />

      <template v-else>
        <div class="flex h-11 shrink-0 items-center justify-between px-3.5">
          <div class="flex min-w-0 items-center gap-2">
            <ChevronLeft class="size-4.5 shrink-0 text-fg-primary" :stroke-width="1.75" />
            <div
              class="grid size-7 shrink-0 place-items-center rounded-full bg-surface-inverse text-[11px] font-semibold text-fg-inverse"
            >
              K
            </div>
            <span class="truncate text-[13px] font-medium text-fg-primary">
              {{ t("spaces.publishing.preview.authorName") }}
            </span>
          </div>
          <div class="flex shrink-0 items-center gap-2.5">
            <span
              class="rounded-full border px-3 py-0.5 text-[11.5px] font-medium"
              :style="{
                borderColor: PREVIEW_BRAND_COLORS.xiaohongshu.primaryBorder,
                color: PREVIEW_BRAND_COLORS.xiaohongshu.primary,
              }"
            >
              {{ t("spaces.publishing.preview.follow") }}
            </span>
            <Share2 class="size-4 text-fg-secondary" :stroke-width="1.6" />
          </div>
        </div>

        <div class="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto [&::-webkit-scrollbar]:hidden">
          <div v-if="videoAsset" class="bg-black">
            <video
              :src="toDesktopAssetUrl(videoAsset.assetPath)"
              :poster="videoAsset.thumbnailPath ? toDesktopAssetUrl(videoAsset.thumbnailPath) : undefined"
              controls
              playsinline
              preload="metadata"
              class="max-h-[360px] w-full object-contain"
            />
          </div>

          <div
            v-else
            class="group relative w-full overflow-hidden bg-surface-muted"
            :style="detailMediaStyle"
          >
            <img
              v-if="currentSlide"
              :src="currentSlide"
              alt="Xiaohongshu slide"
              class="size-full object-cover"
              @load="recordImageLoad(imageAssets[safeIndex]?.assetId ?? `slide-${safeIndex}`, $event)"
            />
            <div
              v-else
              class="flex size-full flex-col items-center justify-center gap-2 px-6 text-center text-fg-tertiary"
            >
              <ImageOff class="size-7 opacity-45" :stroke-width="1.4" />
              <p class="text-caption">{{ t("spaces.publishing.validation.xiaohongshuNeedsImage") }}</p>
            </div>

            <span
              v-if="carouselItems.length > 1"
              class="absolute top-2.5 right-2.5 rounded-full bg-black/45 px-2 py-0.5 text-[10.5px] font-medium text-white tabular-nums backdrop-blur-xs"
            >
              {{ safeIndex + 1 }}/{{ carouselItems.length }}
            </span>

            <template v-if="carouselItems.length > 1">
              <button
                type="button"
                class="absolute top-1/2 left-2 grid size-6.5 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur-xs transition-opacity group-hover:opacity-100 hover:bg-black/55"
                @click="stepSlide(-1)"
              >
                <ChevronLeft class="size-3.5" :stroke-width="2" />
              </button>
              <button
                type="button"
                class="absolute top-1/2 right-2 grid size-6.5 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur-xs transition-opacity group-hover:opacity-100 hover:bg-black/55"
                @click="stepSlide(1)"
              >
                <ChevronRight class="size-3.5" :stroke-width="2" />
              </button>
            </template>
          </div>

          <div v-if="carouselItems.length > 1" class="flex items-center justify-center gap-1.5 pt-2.5 pb-1">
            <button
              v-for="(_, i) in carouselItems"
              :key="i"
              type="button"
              class="size-1.5 rounded-full transition-colors duration-150"
              :class="i === safeIndex ? '' : 'bg-stroke-strong'"
              :style="
                i === safeIndex ? { backgroundColor: PREVIEW_BRAND_COLORS.xiaohongshu.primary } : undefined
              "
              @click="activeSlideIndex = i"
            />
          </div>

          <div class="space-y-2.5 px-4 pt-2.5 pb-5">
            <h3 class="text-[15.5px] leading-[1.42] font-semibold tracking-tight text-fg-primary">
              {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
            </h3>
            <p
              v-if="payload.plainText"
              class="text-[13.5px] leading-[1.72] whitespace-pre-line text-fg-primary/90"
            >
              {{ payload.plainText }}
            </p>
            <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5 pt-0.5">
              <span v-for="tag in payload.tags" :key="tag" class="text-[13px] text-fg-accent">
                #{{ tag }}
              </span>
            </div>
            <p class="pt-1 text-[11px] text-fg-tertiary">
              {{ t("spaces.publishing.preview.editedJustNow") }}
            </p>
          </div>
        </div>

        <div
          class="flex h-11 shrink-0 items-center justify-between gap-2.5 border-t border-stroke-divider/60 px-3.5"
        >
          <div
            class="flex h-7.5 flex-1 items-center gap-1.5 rounded-full bg-surface-muted px-3 text-[11.5px] text-fg-tertiary"
          >
            <Pencil class="size-3 shrink-0 opacity-70" :stroke-width="1.6" />
            <span class="truncate">{{ t("spaces.publishing.preview.saySomething") }}</span>
          </div>
          <div class="flex shrink-0 items-center gap-3 text-[11.5px] text-fg-primary">
            <button
              type="button"
              class="flex items-center gap-1 transition-colors"
              :style="liked ? { color: PREVIEW_BRAND_COLORS.xiaohongshu.primary } : undefined"
              @click="liked = !liked"
            >
              <Heart
                class="size-4"
                :stroke-width="1.6"
                :style="liked ? { fill: PREVIEW_BRAND_COLORS.xiaohongshu.primary } : undefined"
              />
              <span>{{ t("spaces.publishing.preview.like") }}</span>
            </button>
            <button
              type="button"
              class="flex items-center gap-1 transition-colors"
              :style="starred ? { color: PREVIEW_BRAND_COLORS.xiaohongshu.star } : undefined"
              @click="starred = !starred"
            >
              <Star
                class="size-4"
                :stroke-width="1.6"
                :style="starred ? { fill: PREVIEW_BRAND_COLORS.xiaohongshu.star } : undefined"
              />
              <span>{{ t("spaces.publishing.preview.collect") }}</span>
            </button>
            <span class="flex items-center gap-1 text-fg-secondary">
              <MessageCircle class="size-4" :stroke-width="1.6" />
              <span>{{ t("spaces.publishing.preview.comment") }}</span>
            </span>
          </div>
        </div>
      </template>
    </PreviewPhoneChrome>
  </div>
</template>
