<script setup lang="ts">
import { Heart, MessageCircle, Play, Plus, Share2, Star } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../../draft-state";
import { PREVIEW_BRAND_COLORS } from "./platform-brand-palette";
import PreviewPhoneChrome from "./PreviewPhoneChrome.vue";

const props = defineProps<{
  platformId: SocialPlatformId;
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
}>();

const { t } = useI18n();
const liked = ref(false);
const starred = ref(false);

const isChannels = computed(() => props.platformId === "wechat_channels");
const videoAsset = computed(() => props.assets.find(isVideoAsset) ?? null);
const coverImage = computed(() => props.assets.find((a) => !isVideoAsset(a)) ?? null);
const isLandscapeMedia = computed(() => {
  const m = videoAsset.value ?? coverImage.value;
  return Boolean(m?.width && m?.height && m.width > m.height);
});

const captionText = computed(() => {
  const title = props.payload.title.trim();
  const body = props.payload.plainText.trim();
  if (title && body && !body.startsWith(title)) return `${title} ${body}`;
  return title || body;
});
</script>

<template>
  <PreviewPhoneChrome width-class="w-[356px]" variant="dark">
    <div class="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
      <video
        v-if="videoAsset"
        :src="toDesktopAssetUrl(videoAsset.assetPath)"
        :poster="videoAsset.thumbnailPath ? toDesktopAssetUrl(videoAsset.thumbnailPath) : undefined"
        controls
        playsinline
        preload="metadata"
        class="size-full"
        :class="isLandscapeMedia ? 'object-contain' : 'object-cover'"
      />
      <img
        v-else-if="coverImage"
        :src="toDesktopAssetUrl(coverImage.assetPath)"
        :alt="coverImage.fileName"
        class="size-full"
        :class="isLandscapeMedia ? 'object-contain' : 'object-cover'"
      />
      <div v-else class="flex flex-col items-center gap-2 text-white/55">
        <div
          class="grid size-12 place-items-center rounded-full border border-white/20 bg-white/10 backdrop-blur-xs"
        >
          <Play class="ml-0.5 size-5 fill-white text-white" />
        </div>
        <span class="text-caption-sm">9:16</span>
      </div>

      <div
        class="pointer-events-none absolute inset-x-0 top-0 flex h-12 items-center justify-center gap-5 bg-gradient-to-b from-black/65 to-transparent text-[13px] font-medium"
      >
        <span class="text-white/60">{{ t("spaces.publishing.preview.follow") }}</span>
        <span class="relative text-white">
          {{ t("spaces.publishing.preview.recommended") }}
          <span class="absolute -bottom-1 left-1/2 h-0.5 w-4 -translate-x-1/2 rounded-full bg-white" />
        </span>
      </div>

      <div class="absolute right-3 bottom-16 z-10 flex flex-col items-center gap-4 text-[11px] text-white/95">
        <div class="relative mb-1">
          <div
            class="grid size-10 place-items-center rounded-full bg-white/15 text-[13px] font-semibold ring-2 ring-white/80 backdrop-blur-xs"
          >
            K
          </div>
          <span
            class="absolute -bottom-1.5 left-1/2 grid size-4.5 -translate-x-1/2 place-items-center rounded-full text-fg-on-accent"
            :style="{
              backgroundColor: isChannels
                ? PREVIEW_BRAND_COLORS.wechatChannels.primary
                : PREVIEW_BRAND_COLORS.douyin.primary,
            }"
          >
            <Plus class="size-3" :stroke-width="2.5" />
          </span>
        </div>

        <button type="button" class="flex flex-col items-center gap-0.5" @click="liked = !liked">
          <Heart
            class="size-6.5 drop-shadow"
            :class="liked ? '' : 'text-fg-on-image'"
            :style="
              liked
                ? { color: PREVIEW_BRAND_COLORS.douyin.primary, fill: PREVIEW_BRAND_COLORS.douyin.primary }
                : undefined
            "
            :stroke-width="1.75"
          />
          <span>{{ t("spaces.publishing.preview.like") }}</span>
        </button>

        <span class="flex flex-col items-center gap-0.5">
          <MessageCircle class="size-6.5 drop-shadow" :stroke-width="1.75" />
          <span>{{ t("spaces.publishing.preview.comment") }}</span>
        </span>

        <button type="button" class="flex flex-col items-center gap-0.5" @click="starred = !starred">
          <Star
            class="size-6.5 drop-shadow"
            :class="starred ? '' : 'text-fg-on-image'"
            :style="
              starred
                ? { color: PREVIEW_BRAND_COLORS.douyin.star, fill: PREVIEW_BRAND_COLORS.douyin.star }
                : undefined
            "
            :stroke-width="1.75"
          />
          <span>{{ t("spaces.publishing.preview.collect") }}</span>
        </button>

        <span class="flex flex-col items-center gap-0.5">
          <Share2 class="size-6 drop-shadow" :stroke-width="1.75" />
          <span>{{ t("spaces.publishing.preview.share") }}</span>
        </span>
      </div>

      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-12 pr-16 pb-4 text-white"
      >
        <p class="text-[14px] font-semibold tracking-tight">
          {{
            isChannels
              ? t("spaces.publishing.preview.authorName")
              : `@${t("spaces.publishing.preview.authorName")}`
          }}
        </p>
        <p class="mt-1 line-clamp-3 text-[12.5px] leading-[1.52] text-white/90">
          {{ captionText || t("spaces.publishing.preview.emptyBodyHint") }}
        </p>
        <div v-if="payload.tags.length > 0" class="mt-1.5 flex flex-wrap gap-1.5">
          <span
            v-for="tag in payload.tags.slice(0, 5)"
            :key="tag"
            class="text-[12px] font-medium"
            :class="isChannels ? '' : 'text-fg-on-image'"
            :style="isChannels ? { color: PREVIEW_BRAND_COLORS.wechatChannels.tagText } : undefined"
          >
            #{{ tag }}
          </span>
        </div>
      </div>
    </div>
  </PreviewPhoneChrome>
</template>
