<script setup lang="ts">
import {
  ArrowBigUp,
  Bookmark,
  Globe,
  Heart,
  MessageCircle,
  Repeat2,
  Send,
  Share,
  ThumbsUp,
} from "@lucide/vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength } from "../destinations/destination-spec";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

defineProps<{
  platformId: SocialPlatformId;
  viewportMode: "mobile" | "desktop";
  payload: PublishDispatchPayload;
  videoAsset: StagedPublishAsset | undefined;
  imageAssets: readonly StagedPublishAsset[];
}>();

const focusedThreadIndex = defineModel<number>("focusedThreadIndex", { default: 0 });

const { t } = useI18n();
const xSpec = getPlatformSpec("x");

function tweetWeight(text: string): number {
  return measurePlatformTextLength(text, xSpec);
}
</script>

<template>
  <div
    v-if="platformId === 'x'"
    class="mx-auto w-full max-w-[440px] overflow-hidden rounded-2xl border border-stroke-default bg-surface-raised shadow-panel"
  >
    <div
      v-for="(seg, idx) in payload.threadItems"
      :key="seg.id"
      class="flex cursor-pointer gap-3 px-4 py-3.5 transition-colors duration-150"
      :class="[
        idx > 0 && 'border-t border-stroke-divider/60',
        focusedThreadIndex === idx ? 'bg-surface-accent-subtle/50' : 'hover:bg-surface-muted/40',
      ]"
      @click="focusedThreadIndex = idx"
    >
      <div class="flex flex-col items-center">
        <span
          class="grid size-9 shrink-0 place-items-center rounded-full bg-fg-primary text-caption font-semibold text-fg-inverse"
        >
          K
        </span>
        <span
          v-if="idx < payload.threadItems.length - 1"
          class="mt-1.5 w-0.5 flex-1 rounded-full bg-stroke-strong/75"
        />
      </div>

      <div class="min-w-0 flex-1 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-1 text-caption">
            <span class="truncate font-semibold text-fg-primary">Knovum</span>
            <svg viewBox="0 0 20 20" class="size-3.5 shrink-0 text-[#1D9BF0]" fill="currentColor" aria-hidden="true">
              <path
                d="M10 1.8l2.1 1.6 2.6-.3.9 2.5 2.2 1.4-.6 2.5 1.1 2.4-1.9 1.8-.1 2.6-2.6.5-1.7 2-2.4-.9-2.4.9-1.7-2-2.6-.5-.1-2.6-1.9-1.8 1.1-2.4-.6-2.5 2.2-1.4.9-2.5 2.6.3L10 1.8Zm-1.1 11.4 4.8-4.8-1.1-1.1-3.7 3.7-1.6-1.6-1.1 1.1 2.7 2.7Z"
              />
            </svg>
            <span class="truncate text-fg-tertiary">@knovum · now</span>
          </div>
          <span
            class="shrink-0 text-caption-sm tabular-nums"
            :class="tweetWeight(seg.text) > xSpec.maxBodyChars ? 'font-medium text-fg-danger' : 'text-fg-tertiary'"
          >
            {{ tweetWeight(seg.text) }}/{{ xSpec.maxBodyChars }}
          </span>
        </div>

        <p class="text-[14.5px] leading-[1.58] whitespace-pre-line text-fg-primary">{{ seg.text }}</p>

        <video
          v-if="idx === 0 && videoAsset"
          :src="toDesktopAssetUrl(videoAsset.assetPath)"
          controls
          playsinline
          class="max-h-56 w-full rounded-xl bg-surface-inverse object-contain"
        />
        <div
          v-else-if="idx === 0 && imageAssets.length > 0"
          class="grid gap-1 overflow-hidden rounded-xl border border-stroke-divider"
          :class="imageAssets.length === 1 ? 'grid-cols-1' : 'grid-cols-2'"
        >
          <img
            v-for="img in imageAssets.slice(0, 4)"
            :key="img.assetId"
            :src="toDesktopAssetUrl(img.assetPath)"
            :alt="img.fileName"
            class="aspect-video w-full object-cover"
          />
        </div>

        <div class="flex items-center justify-between pt-1 pr-6 text-fg-tertiary">
          <MessageCircle class="size-3.5" :stroke-width="1.6" />
          <Repeat2 class="size-3.5" :stroke-width="1.6" />
          <Heart class="size-3.5" :stroke-width="1.6" />
          <Bookmark class="size-3.5" :stroke-width="1.6" />
          <Share class="size-3.5" :stroke-width="1.6" />
        </div>
      </div>
    </div>
  </div>

  <article
    v-else-if="platformId === 'zhihu'"
    class="mx-auto w-full overflow-hidden rounded-2xl border border-stroke-default bg-surface-raised shadow-panel transition-all duration-200"
    :class="viewportMode === 'mobile' ? 'max-w-[368px]' : 'max-w-[520px]'"
  >
    <header class="flex h-11 items-center justify-between border-b border-stroke-divider px-5">
      <div class="flex items-center gap-2 text-caption font-semibold">
        <span class="text-[#056DE8]">知乎</span>
        <span class="h-3 w-px bg-stroke-strong" />
        <span class="text-fg-secondary">专栏</span>
      </div>
      <span class="rounded-full bg-[#056DE8]/10 px-2.5 py-0.5 text-caption-sm font-medium text-[#056DE8]">
        {{ t("spaces.publishing.preview.follow") }}
      </span>
    </header>

    <div class="space-y-3.5 px-5 py-5">
      <h2 v-if="payload.title" class="text-[19px] leading-snug font-semibold text-fg-primary">
        {{ payload.title }}
      </h2>
      <div class="flex items-center gap-2.5">
        <span class="grid size-7 shrink-0 place-items-center rounded-md bg-fg-primary text-caption-sm font-semibold text-fg-inverse">
          K
        </span>
        <div class="min-w-0">
          <p class="text-caption font-semibold text-fg-primary">Knovum</p>
          <p class="text-caption-sm text-fg-tertiary">Knowledge Workspace</p>
        </div>
      </div>
      <div class="publish-html-preview" v-html="payload.bodyHtml" />
    </div>

    <footer class="flex items-center justify-between border-t border-stroke-divider px-5 py-3">
      <div class="flex items-center gap-1.5">
        <span class="inline-flex items-center gap-1 rounded-md bg-[#056DE8]/10 px-2.5 py-1 text-caption-sm font-medium text-[#056DE8]">
          <ArrowBigUp class="size-3.5 fill-current" />
          <span class="tabular-nums">42</span>
        </span>
      </div>
      <div class="flex items-center gap-4 text-fg-tertiary">
        <MessageCircle class="size-4" :stroke-width="1.6" />
        <Bookmark class="size-4" :stroke-width="1.6" />
        <Share class="size-4" :stroke-width="1.6" />
      </div>
    </footer>
  </article>

  <article
    v-else-if="platformId === 'linkedin'"
    class="mx-auto w-full max-w-[460px] overflow-hidden rounded-2xl border border-stroke-default bg-surface-raised shadow-panel"
  >
    <header class="flex items-center gap-2.5 px-4 pt-4 pb-2">
      <span class="grid size-10 shrink-0 place-items-center rounded-full bg-[#0A66C2] text-body font-semibold text-white">
        K
      </span>
      <div class="min-w-0 flex-1">
        <p class="truncate text-caption font-semibold text-fg-primary">Knovum</p>
        <p class="flex items-center gap-1 text-caption-sm text-fg-tertiary">
          <span>Just now ·</span>
          <Globe class="size-3" :stroke-width="1.7" />
        </p>
      </div>
    </header>

    <div class="space-y-3 px-4 py-2.5">
      <p v-if="payload.title" class="text-body-lg font-semibold text-fg-primary">{{ payload.title }}</p>
      <p v-if="payload.plainText" class="text-body leading-[1.65] whitespace-pre-line text-fg-primary">
        {{ payload.plainText }}
      </p>
      <div
        v-if="imageAssets.length > 0"
        class="grid gap-1 overflow-hidden rounded-xl border border-stroke-divider"
        :class="imageAssets.length === 1 ? 'grid-cols-1' : 'grid-cols-2'"
      >
        <img
          v-for="asset in imageAssets.slice(0, 4)"
          :key="asset.assetId"
          :src="toDesktopAssetUrl(asset.assetPath)"
          :alt="asset.fileName"
          class="aspect-video w-full object-cover"
        />
      </div>
      <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5 text-caption font-medium text-[#0A66C2] dark:text-fg-accent">
        <span v-for="tag in payload.tags" :key="tag">#{{ tag }}</span>
      </div>
    </div>

    <footer class="grid grid-cols-4 border-t border-stroke-divider px-2 py-2 text-fg-secondary">
      <span class="flex items-center justify-center gap-1.5 py-1 text-caption-sm">
        <ThumbsUp class="size-3.5" :stroke-width="1.6" />
      </span>
      <span class="flex items-center justify-center gap-1.5 py-1 text-caption-sm">
        <MessageCircle class="size-3.5" :stroke-width="1.6" />
      </span>
      <span class="flex items-center justify-center gap-1.5 py-1 text-caption-sm">
        <Repeat2 class="size-3.5" :stroke-width="1.6" />
      </span>
      <span class="flex items-center justify-center gap-1.5 py-1 text-caption-sm">
        <Send class="size-3.5" :stroke-width="1.6" />
      </span>
    </footer>
  </article>

  <article
    v-else
    class="mx-auto w-full overflow-hidden rounded-2xl border border-stroke-default bg-surface-raised shadow-panel transition-all duration-200"
    :class="viewportMode === 'mobile' ? 'max-w-[368px]' : 'max-w-[520px]'"
  >
    <header class="flex items-center justify-between border-b border-stroke-divider px-5 py-3">
      <div class="flex min-w-0 items-center gap-2">
        <SpacePublishPlatformMark
          :platform-id="platformId"
          class="size-4 shrink-0"
          :class="platformId === 'juejin' ? 'text-[#1E80FF]' : 'text-fg-primary'"
        />
        <span class="truncate text-caption font-semibold text-fg-primary">
          {{ t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]) }}
        </span>
        <span v-if="payload.subreddit" class="truncate text-caption-sm text-fg-tertiary">
          · {{ payload.subreddit }}
        </span>
      </div>
      <span class="rounded-md bg-surface-muted px-2 py-0.5 text-caption-sm text-fg-tertiary tabular-nums">
        {{ payload.plainText.length }}
      </span>
    </header>

    <div class="space-y-3.5 px-5 py-4">
      <h3 v-if="payload.title" class="text-[18px] leading-snug font-semibold text-fg-primary">
        {{ payload.title }}
      </h3>
      <div
        v-if="getPlatformSpec(platformId).richFormat === 'markdown'"
        class="publish-html-preview"
        v-html="payload.bodyHtml"
      />
      <p v-else-if="payload.plainText" class="text-body leading-[1.7] whitespace-pre-line text-fg-primary">
        {{ payload.plainText }}
      </p>

      <video
        v-if="videoAsset"
        :src="toDesktopAssetUrl(videoAsset.assetPath)"
        controls
        playsinline
        class="max-h-56 w-full rounded-xl bg-surface-inverse object-contain"
      />
      <div
        v-else-if="imageAssets.length > 0"
        class="grid gap-1.5"
        :class="imageAssets.length === 1 ? 'grid-cols-1' : 'grid-cols-2'"
      >
        <img
          v-for="asset in imageAssets.slice(0, 4)"
          :key="asset.assetId"
          :src="toDesktopAssetUrl(asset.assetPath)"
          :alt="asset.fileName"
          class="aspect-video w-full rounded-lg object-cover"
        />
      </div>

      <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5 pt-1">
        <span
          v-for="tag in payload.tags"
          :key="tag"
          class="rounded-md bg-surface-muted px-2 py-0.5 text-caption-sm text-fg-secondary"
        >
          #{{ tag }}
        </span>
      </div>
    </div>

    <footer class="flex items-center justify-around border-t border-stroke-divider px-4 py-2.5 text-fg-tertiary">
      <ThumbsUp class="size-3.5" :stroke-width="1.6" />
      <MessageCircle class="size-3.5" :stroke-width="1.6" />
      <Bookmark class="size-3.5" :stroke-width="1.6" />
      <Share class="size-3.5" :stroke-width="1.6" />
    </footer>
  </article>
</template>
