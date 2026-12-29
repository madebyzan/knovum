<script setup lang="ts">
import { Bookmark, CircleDollarSign, Play, Share2, Star, ThumbsDown, ThumbsUp } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../../draft-state";
import { resolveVideoPosterUrl } from "./media-aspect";
import { PREVIEW_BRAND_COLORS } from "./platform-brand-palette";
import PreviewAuthorAvatar from "./PreviewAuthorAvatar.vue";
import { usePreviewAuthor } from "./use-preview-author";

const props = defineProps<{
  platformId: SocialPlatformId;
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
}>();

const { t } = useI18n();
const author = usePreviewAuthor();
const expanded = ref(false);
const liked = ref(false);
const starred = ref(false);

const isBilibili = computed(() => props.platformId === "bilibili");
const videoAsset = computed(() => props.assets.find(isVideoAsset) ?? null);
const thumbnail = computed(() => props.assets.find((a) => !isVideoAsset(a)) ?? null);
const hasFold = computed(() => props.payload.plainText.length > 150);
const visibleText = computed(() => {
  if (!hasFold.value || expanded.value) return props.payload.plainText;
  return `${props.payload.plainText.slice(0, 150)}...`;
});
</script>

<template>
  <article
    class="mx-auto w-full max-w-[540px] overflow-hidden rounded-2xl border border-stroke-divider bg-surface-raised shadow-panel"
  >
    <div class="relative aspect-video w-full bg-black">
      <video
        v-if="videoAsset"
        :src="toDesktopAssetUrl(videoAsset.assetPath)"
        :poster="resolveVideoPosterUrl(videoAsset, thumbnail)"
        controls
        playsinline
        preload="metadata"
        class="size-full object-contain"
      />
      <template v-else>
        <img
          v-if="thumbnail"
          :src="toDesktopAssetUrl(thumbnail.assetPath)"
          :alt="thumbnail.fileName"
          class="size-full object-contain"
        />
        <div v-else class="grid size-full place-items-center text-white/60">
          <div class="flex flex-col items-center gap-2">
            <div
              class="grid size-12 place-items-center rounded-full text-fg-on-accent shadow-dialog"
              :style="{
                backgroundColor: isBilibili
                  ? PREVIEW_BRAND_COLORS.bilibili.pink
                  : PREVIEW_BRAND_COLORS.youtube.primary,
              }"
            >
              <Play class="ml-0.5 size-5 fill-current" />
            </div>
            <span class="text-caption-sm">{{ isBilibili ? "16:9 / 4:3" : "16:9" }}</span>
          </div>
        </div>
        <span
          class="absolute right-2.5 bottom-2.5 rounded-sm bg-black/80 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums"
        >
          00:00
        </span>
      </template>
    </div>

    <div class="space-y-3 p-4">
      <h2 class="line-clamp-2 text-[17px] leading-snug font-bold text-fg-primary">
        {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
      </h2>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <PreviewAuthorAvatar
            size-class="size-9"
            :fallback-class="isBilibili ? 'text-fg-on-accent' : 'bg-surface-inverse text-fg-inverse'"
            :fallback-style="isBilibili ? { backgroundColor: PREVIEW_BRAND_COLORS.bilibili.blue } : undefined"
          />
          <div>
            <p class="flex items-center gap-1.5 text-caption font-semibold text-fg-primary">
              <span>{{ author.name.value }}</span>
              <span
                v-if="isBilibili"
                class="rounded px-1 py-px text-[10px] font-semibold"
                :style="{
                  backgroundColor: PREVIEW_BRAND_COLORS.bilibili.pinkTint,
                  color: PREVIEW_BRAND_COLORS.bilibili.pink,
                }"
              >
                UP
              </span>
            </p>
            <p class="text-caption-sm text-fg-tertiary">
              {{
                isBilibili
                  ? t("spaces.publishing.preview.authorBio")
                  : t("spaces.publishing.preview.youtubeChannel")
              }}
            </p>
          </div>
          <span
            class="ml-1 rounded-full px-3.5 py-1 text-caption-sm font-medium"
            :class="isBilibili ? 'text-fg-on-accent' : 'bg-surface-inverse text-fg-inverse'"
            :style="isBilibili ? { backgroundColor: PREVIEW_BRAND_COLORS.bilibili.blue } : undefined"
          >
            {{
              isBilibili
                ? `+ ${t("spaces.publishing.preview.follow")}`
                : t("spaces.publishing.preview.subscribe")
            }}
          </span>
        </div>

        <div v-if="isBilibili" class="flex items-center gap-1.5 text-caption-sm text-fg-secondary">
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1 rounded-full bg-surface-control px-2.5 transition-colors"
            :class="liked ? '' : 'hover:text-fg-primary'"
            :style="liked ? { color: PREVIEW_BRAND_COLORS.bilibili.blue } : undefined"
            @click="liked = !liked"
          >
            <ThumbsUp class="size-3.5" :class="liked ? 'fill-current' : ''" />
            <span>{{ t("spaces.publishing.preview.like") }}</span>
          </button>
          <span class="inline-flex h-8 items-center gap-1 rounded-full bg-surface-control px-2.5">
            <CircleDollarSign class="size-3.5" /> {{ t("spaces.publishing.preview.coin") }}
          </span>
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1 rounded-full bg-surface-control px-2.5 transition-colors"
            :class="starred ? '' : 'hover:text-fg-primary'"
            :style="starred ? { color: PREVIEW_BRAND_COLORS.bilibili.blue } : undefined"
            @click="starred = !starred"
          >
            <Star class="size-3.5" :class="starred ? 'fill-current' : ''" />
            <span>{{ t("spaces.publishing.preview.collect") }}</span>
          </button>
          <span class="inline-flex h-8 items-center gap-1 rounded-full bg-surface-control px-2.5">
            <Share2 class="size-3.5" />
          </span>
        </div>

        <div v-else class="flex items-center gap-1.5 text-caption-sm text-fg-primary">
          <div
            class="inline-flex h-8 items-center divide-x divide-stroke-divider rounded-full bg-surface-control"
          >
            <span class="inline-flex items-center gap-1.5 px-3">
              <ThumbsUp class="size-3.5" /> {{ t("spaces.publishing.preview.like") }}
            </span>
            <span class="inline-flex items-center px-2.5"><ThumbsDown class="size-3.5" /></span>
          </div>
          <span class="inline-flex h-8 items-center gap-1 rounded-full bg-surface-control px-3">
            <Share2 class="size-3.5" /> {{ t("spaces.publishing.preview.share") }}
          </span>
          <span class="inline-flex h-8 items-center gap-1 rounded-full bg-surface-control px-2.5">
            <Bookmark class="size-3.5" />
          </span>
        </div>
      </div>

      <div class="rounded-xl bg-surface-muted/85 px-3.5 py-2.5 text-caption leading-relaxed text-fg-primary">
        <p class="mb-1 text-caption-sm font-semibold text-fg-secondary">
          {{ t("spaces.publishing.preview.justNow") }}
        </p>
        <p v-if="payload.plainText" class="break-words whitespace-pre-line">
          {{ visibleText }}
          <button
            v-if="hasFold"
            type="button"
            class="ml-1 font-semibold text-fg-primary hover:underline"
            @click="expanded = !expanded"
          >
            {{ expanded ? t("spaces.publishing.preview.showLess") : t("spaces.publishing.preview.seeMore") }}
          </button>
        </p>
        <p v-else class="text-fg-tertiary">{{ t("spaces.publishing.preview.emptyBodyHint") }}</p>

        <div v-if="payload.tags.length > 0" class="mt-2.5 flex flex-wrap gap-1.5">
          <span
            v-for="tag in payload.tags"
            :key="tag"
            :class="
              isBilibili
                ? 'rounded-full bg-surface-raised px-2.5 py-0.5 text-caption-sm text-fg-secondary ring-1 ring-stroke-divider'
                : 'text-caption-sm text-fg-accent'
            "
          >
            {{ isBilibili ? tag : `#${tag}` }}
          </span>
        </div>
      </div>
    </div>
  </article>
</template>
