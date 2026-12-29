<script setup lang="ts">
import { Bookmark, Heart, MessageCircle, Repeat2, Share } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "../../destinations/catalog";
import {
  effectivePlatformLimits,
  findMissingHashtags,
  isNearCharLimit,
  measurePlatformTextLength,
  resolvePlatformPostText,
  type XComposeOptions,
} from "../../destinations/destination-spec";
import { isVideoAsset } from "../../draft-state";
import { useAdaptiveImageRatio } from "./media-aspect";
import { PREVIEW_BRAND_COLORS } from "./platform-brand-palette";
import PreviewAuthorAvatar from "./PreviewAuthorAvatar.vue";
import { usePreviewAuthor } from "./use-preview-author";

const props = defineProps<{
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
  xOptions?: XComposeOptions | undefined;
}>();

const focusedThreadIndex = defineModel<number>("focusedThreadIndex", { required: true });

const { t } = useI18n();
const author = usePreviewAuthor();
const xSpec = getPlatformSpec("x");
const { recordImageLoad, resolveAspectStyle } = useAdaptiveImageRatio();

const videoAsset = computed(() => props.assets.find(isVideoAsset) ?? null);
const imageAssets = computed(() => props.assets.filter((a) => !isVideoAsset(a)).slice(0, 4));
const effectiveLimits = computed(() => effectivePlatformLimits(xSpec, props.xOptions));
const xItems = computed(() => {
  const raw =
    effectiveLimits.value.supportsThread && props.payload.threadItems.length > 0
      ? props.payload.threadItems
      : [{ index: 0, text: props.payload.plainText }];
  const max = effectiveLimits.value.maxBodyChars;
  return raw.map((item, idx) => {
    const length = measurePlatformTextLength(
      resolvePlatformPostText(xSpec, item.text, props.payload.tags, idx),
      xSpec,
    );
    const counterClass =
      length > max
        ? "font-medium text-fg-danger"
        : isNearCharLimit(length, max)
          ? "text-fg-warning"
          : "text-fg-tertiary";
    return { text: item.text, length, counterClass };
  });
});

const footerTags = computed(() => findMissingHashtags(xItems.value[0]?.text ?? "", props.payload.tags));
</script>

<template>
  <div
    class="mx-auto w-full max-w-[490px] overflow-hidden rounded-2xl border border-stroke-divider bg-surface-raised shadow-panel"
  >
    <div
      v-for="(item, idx) in xItems"
      :key="idx"
      class="flex cursor-pointer gap-3 px-4 py-3.5 transition-colors duration-150"
      :class="[
        idx < xItems.length - 1 ? 'border-b border-stroke-divider/60' : '',
        focusedThreadIndex === idx ? 'bg-surface-selected/35' : 'hover:bg-surface-muted/40',
      ]"
      @click="focusedThreadIndex = idx"
    >
      <div class="flex w-10 shrink-0 flex-col items-center">
        <PreviewAuthorAvatar size-class="size-10" />
        <div v-if="idx < xItems.length - 1" class="mt-1.5 w-0.5 flex-1 rounded-full bg-stroke-default" />
      </div>

      <div class="min-w-0 flex-1 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-1 text-[14px]">
            <span class="truncate font-bold text-fg-primary">
              {{ author.name.value }}
            </span>
            <svg
              class="size-4 shrink-0"
              :style="{ color: PREVIEW_BRAND_COLORS.x.accent }"
              viewBox="0 0 22 22"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"
              />
            </svg>
            <span class="truncate text-caption text-fg-tertiary">
              @{{ author.handle.value }} · {{ t("spaces.publishing.preview.justNow") }}
            </span>
          </div>
          <span class="shrink-0 text-caption-sm tabular-nums" :class="item.counterClass">
            {{ item.length.toLocaleString() }}/{{ effectiveLimits.maxBodyChars.toLocaleString() }}
          </span>
        </div>

        <p
          v-if="item.text"
          class="text-[15px] leading-[1.48] break-words whitespace-pre-line text-fg-primary"
        >
          {{ item.text }}
        </p>
        <div v-else class="space-y-1.5 py-1">
          <div class="h-2.5 w-10/12 rounded-full bg-surface-muted" />
          <div class="h-2.5 w-3/5 rounded-full bg-surface-muted" />
        </div>

        <div
          v-if="idx === 0 && videoAsset"
          class="overflow-hidden rounded-2xl border border-stroke-divider bg-black"
        >
          <video
            :src="toDesktopAssetUrl(videoAsset.assetPath)"
            :poster="videoAsset.thumbnailPath ? toDesktopAssetUrl(videoAsset.thumbnailPath) : undefined"
            controls
            playsinline
            preload="metadata"
            class="max-h-72 w-full object-contain"
          />
        </div>

        <div
          v-else-if="idx === 0 && imageAssets.length > 0"
          class="grid gap-0.5 overflow-hidden rounded-2xl border border-stroke-divider bg-surface-muted"
          :class="imageAssets.length > 1 ? 'grid-cols-2' : 'grid-cols-1'"
        >
          <div
            v-for="img in imageAssets"
            :key="img.assetId"
            class="overflow-hidden"
            :style="
              imageAssets.length === 1
                ? resolveAspectStyle('x', img.assetId, { width: img.width, height: img.height })
                : undefined
            "
            :class="imageAssets.length > 1 ? 'aspect-[16/10]' : 'w-full'"
          >
            <img
              :src="toDesktopAssetUrl(img.assetPath)"
              :alt="img.fileName"
              class="size-full object-cover"
              @load="recordImageLoad(img.assetId, $event)"
            />
          </div>
        </div>

        <div v-if="idx === 0 && footerTags.length > 0" class="flex flex-wrap gap-1.5 pt-0.5">
          <span
            v-for="tag in footerTags"
            :key="tag"
            class="text-[14px]"
            :style="{ color: PREVIEW_BRAND_COLORS.x.accent }"
          >
            #{{ tag }}
          </span>
        </div>

        <div class="flex items-center justify-between pt-1 pr-4 text-fg-tertiary">
          <MessageCircle class="size-4" :stroke-width="1.5" />
          <Repeat2 class="size-4" :stroke-width="1.5" />
          <Heart class="size-4" :stroke-width="1.5" />
          <Bookmark class="size-4" :stroke-width="1.5" />
          <Share class="size-4" :stroke-width="1.5" />
        </div>
      </div>
    </div>
  </div>
</template>
