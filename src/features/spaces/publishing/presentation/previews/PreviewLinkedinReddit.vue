<script setup lang="ts">
import {
  ArrowBigDown,
  ArrowBigUp,
  Globe,
  MessageSquare,
  MoreHorizontal,
  Repeat2,
  Send,
  Share2,
  ThumbsUp,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../../draft-state";
import { useAdaptiveImageRatio } from "./media-aspect";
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
const linkedinExpanded = ref(false);
const redditVote = ref<0 | 1 | -1>(0);
const { recordImageLoad, resolveAspectStyle } = useAdaptiveImageRatio();

const videoAsset = computed(() => props.assets.find(isVideoAsset) ?? null);
const imageAssets = computed(() => props.assets.filter((a) => !isVideoAsset(a)));
const firstImage = computed(() => imageAssets.value[0] ?? null);

const linkedinHasFold = computed(() => props.payload.plainText.length > 210);
const linkedinVisibleText = computed(() => {
  if (!linkedinHasFold.value || linkedinExpanded.value) return props.payload.plainText;
  return `${props.payload.plainText.slice(0, 210)}...`;
});

const redditSubreddit = computed(() => {
  const raw = props.payload.subreddit?.trim().replace(/^r\//iu, "");
  return raw || "LocalLLaMA";
});
</script>

<template>
  <!-- LinkedIn -->
  <article
    v-if="platformId === 'linkedin'"
    class="mx-auto w-full max-w-[500px] overflow-hidden rounded-2xl border border-stroke-divider bg-surface-raised shadow-panel"
  >
    <div class="space-y-3 p-4">
      <div class="flex items-start justify-between gap-2">
        <div class="flex items-center gap-3">
          <PreviewAuthorAvatar
            size-class="size-12"
            fallback-class="text-fg-on-accent"
            :fallback-style="{ backgroundColor: PREVIEW_BRAND_COLORS.linkedin.primary }"
            text-class="text-body font-bold"
          />
          <div class="min-w-0">
            <p class="truncate text-[14px] font-semibold text-fg-primary">
              {{ author.name.value }}
            </p>
            <p class="truncate text-caption-sm text-fg-tertiary">
              {{ t("spaces.publishing.preview.authorBio") }}
            </p>
            <p class="flex items-center gap-1 text-caption-sm text-fg-tertiary">
              <span>{{ t("spaces.publishing.preview.justNow") }} ·</span>
              <Globe class="size-3" :stroke-width="1.6" />
            </p>
          </div>
        </div>
        <MoreHorizontal class="size-4 text-fg-tertiary" />
      </div>

      <div v-if="payload.plainText" class="text-[14px] leading-[1.58] text-fg-primary">
        <span class="break-words whitespace-pre-line">{{ linkedinVisibleText }}</span>
        <button
          v-if="linkedinHasFold"
          type="button"
          class="ml-1 font-medium text-fg-secondary transition-colors hover:text-fg-accent"
          @click="linkedinExpanded = !linkedinExpanded"
        >
          {{
            linkedinExpanded
              ? t("spaces.publishing.preview.showLess")
              : t("spaces.publishing.preview.seeMore")
          }}
        </button>
      </div>
      <div v-else class="space-y-2 py-2">
        <div class="h-2.5 w-11/12 rounded-full bg-surface-muted" />
        <div class="h-2.5 w-3/4 rounded-full bg-surface-muted" />
      </div>

      <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5">
        <span v-for="tag in payload.tags" :key="tag" class="text-caption font-medium text-fg-accent">
          #{{ tag }}
        </span>
      </div>
    </div>

    <div v-if="videoAsset" class="border-y border-stroke-divider bg-black">
      <video
        :src="toDesktopAssetUrl(videoAsset.assetPath)"
        :poster="videoAsset.thumbnailPath ? toDesktopAssetUrl(videoAsset.thumbnailPath) : undefined"
        controls
        playsinline
        preload="metadata"
        class="max-h-80 w-full object-contain"
      />
    </div>
    <div
      v-else-if="imageAssets.length > 0"
      class="grid gap-0.5 border-y border-stroke-divider bg-surface-muted"
      :class="imageAssets.length > 1 ? 'grid-cols-2' : 'grid-cols-1'"
    >
      <div
        v-for="(img, idx) in imageAssets.slice(0, 4)"
        :key="img.assetId"
        class="relative overflow-hidden"
        :style="
          imageAssets.length === 1
            ? resolveAspectStyle('linkedin', img.assetId, { width: img.width, height: img.height })
            : undefined
        "
        :class="imageAssets.length > 1 ? 'aspect-[4/3]' : 'w-full'"
      >
        <img
          :src="toDesktopAssetUrl(img.assetPath)"
          :alt="img.fileName"
          class="size-full object-cover"
          @load="recordImageLoad(img.assetId, $event)"
        />
        <div
          v-if="idx === 3 && imageAssets.length > 4"
          class="absolute inset-0 grid place-items-center bg-black/55 text-title font-semibold text-white"
        >
          +{{ imageAssets.length - 4 }}
        </div>
      </div>
    </div>

    <div
      class="grid grid-cols-4 border-t border-stroke-divider/70 px-2 py-1.5 text-caption-sm font-medium text-fg-secondary"
    >
      <span class="flex h-8 items-center justify-center gap-1.5 rounded-md hover:bg-surface-control-hover">
        <ThumbsUp class="size-4" :stroke-width="1.6" /> {{ t("spaces.publishing.preview.like") }}
      </span>
      <span class="flex h-8 items-center justify-center gap-1.5 rounded-md hover:bg-surface-control-hover">
        <MessageSquare class="size-4" :stroke-width="1.6" /> {{ t("spaces.publishing.preview.comment") }}
      </span>
      <span class="flex h-8 items-center justify-center gap-1.5 rounded-md hover:bg-surface-control-hover">
        <Repeat2 class="size-4" :stroke-width="1.6" /> {{ t("spaces.publishing.preview.repost") }}
      </span>
      <span class="flex h-8 items-center justify-center gap-1.5 rounded-md hover:bg-surface-control-hover">
        <Send class="size-4" :stroke-width="1.6" /> {{ t("spaces.publishing.preview.send") }}
      </span>
    </div>
  </article>

  <!-- Reddit -->
  <article
    v-else
    class="mx-auto w-full max-w-[580px] overflow-hidden rounded-2xl border border-stroke-divider bg-surface-raised p-4 shadow-panel"
  >
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2 text-caption-sm">
        <div
          class="grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-fg-on-accent"
          :style="{ backgroundColor: PREVIEW_BRAND_COLORS.reddit.upvote }"
        >
          r/
        </div>
        <span class="truncate font-semibold text-fg-primary">r/{{ redditSubreddit }}</span>
        <span class="text-fg-tertiary">• {{ t("spaces.publishing.preview.justNow") }}</span>
      </div>
      <MoreHorizontal class="size-4 text-fg-tertiary" />
    </div>

    <h3 class="mt-2.5 text-[19px] leading-snug font-semibold text-fg-primary">
      {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
    </h3>

    <div v-if="videoAsset" class="mt-3 overflow-hidden rounded-xl border border-stroke-divider bg-black">
      <video
        :src="toDesktopAssetUrl(videoAsset.assetPath)"
        :poster="videoAsset.thumbnailPath ? toDesktopAssetUrl(videoAsset.thumbnailPath) : undefined"
        controls
        playsinline
        preload="metadata"
        class="max-h-80 w-full object-contain"
      />
    </div>
    <div
      v-else-if="firstImage"
      class="mt-3 overflow-hidden rounded-xl border border-stroke-divider bg-surface-muted"
    >
      <img
        :src="toDesktopAssetUrl(firstImage.assetPath)"
        :alt="firstImage.fileName"
        class="max-h-80 w-full object-contain"
      />
    </div>

    <div
      v-if="payload.bodyHtml"
      class="publish-html-preview mt-3 text-[14.5px] leading-[1.68] text-fg-primary"
      v-html="payload.bodyHtml"
    />
    <div v-else class="mt-3 space-y-2 py-2">
      <div class="h-2.5 w-11/12 rounded-full bg-surface-muted" />
      <div class="h-2.5 w-4/5 rounded-full bg-surface-muted" />
    </div>

    <div class="mt-4 flex items-center gap-2 text-caption-sm font-medium">
      <div class="inline-flex h-8 items-center rounded-full bg-surface-control px-1">
        <button
          type="button"
          class="grid size-7 place-items-center rounded-full transition-colors hover:bg-surface-control-hover"
          :aria-label="t('spaces.publishing.preview.upvote')"
          :class="redditVote === 1 ? '' : 'text-fg-secondary'"
          :style="redditVote === 1 ? { color: PREVIEW_BRAND_COLORS.reddit.upvote } : undefined"
          @click="redditVote = redditVote === 1 ? 0 : 1"
        >
          <ArrowBigUp
            class="size-4.5"
            :stroke-width="1.8"
            :style="redditVote === 1 ? { fill: PREVIEW_BRAND_COLORS.reddit.upvote } : undefined"
          />
        </button>
        <span class="px-1 text-fg-primary tabular-nums">{{ 1 + redditVote }}</span>
        <button
          type="button"
          class="grid size-7 place-items-center rounded-full transition-colors hover:bg-surface-control-hover"
          :aria-label="t('spaces.publishing.preview.downvote')"
          :class="redditVote === -1 ? '' : 'text-fg-secondary'"
          :style="redditVote === -1 ? { color: PREVIEW_BRAND_COLORS.reddit.downvote } : undefined"
          @click="redditVote = redditVote === -1 ? 0 : -1"
        >
          <ArrowBigDown
            class="size-4.5"
            :stroke-width="1.8"
            :style="redditVote === -1 ? { fill: PREVIEW_BRAND_COLORS.reddit.downvote } : undefined"
          />
        </button>
      </div>
      <span
        class="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-control px-3 text-fg-secondary"
      >
        <MessageSquare class="size-3.5" /> {{ t("spaces.publishing.preview.comment") }}
      </span>
      <span
        class="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-control px-3 text-fg-secondary"
      >
        <Share2 class="size-3.5" /> {{ t("spaces.publishing.preview.share") }}
      </span>
    </div>
  </article>
</template>
