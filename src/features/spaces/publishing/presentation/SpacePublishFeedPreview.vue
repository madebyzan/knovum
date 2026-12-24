<script setup lang="ts">
import { Bookmark, Heart, MessageCircle, Repeat2, Share, ThumbsUp } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength } from "../destinations/destination-spec";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  platformId: SocialPlatformId;
  payload: PublishDispatchPayload;
  videoAsset: StagedPublishAsset | undefined;
  imageAssets: readonly StagedPublishAsset[];
}>();

const { t } = useI18n();
const xSpec = getPlatformSpec("x");

function tweetWeight(text: string): number {
  return measurePlatformTextLength(text, xSpec);
}
</script>

<template>
  <div
    v-if="platformId === 'x'"
    class="mx-auto w-full max-w-[404px] overflow-hidden rounded-2xl border border-stroke-default bg-surface-raised shadow-panel"
  >
    <div
      v-for="(seg, idx) in payload.threadItems"
      :key="seg.id"
      class="flex gap-3 px-4 py-3.5"
      :class="idx > 0 && 'border-t border-stroke-divider/50'"
    >
      <div class="flex flex-col items-center">
        <span
          class="grid size-8 shrink-0 place-items-center rounded-full bg-surface-inverse text-caption font-semibold text-fg-inverse"
        >
          K
        </span>
        <span
          v-if="idx < payload.threadItems.length - 1"
          class="mt-1.5 w-0.5 flex-1 rounded-full bg-stroke-default"
        />
      </div>

      <div class="min-w-0 flex-1 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-1.5 text-caption">
            <span class="truncate font-semibold text-fg-primary">Knovum</span>
            <span class="truncate text-fg-tertiary">@knovum</span>
          </div>
          <span
            class="shrink-0 text-caption-sm tabular-nums"
            :class="tweetWeight(seg.text) > xSpec.maxBodyChars ? 'text-fg-danger' : 'text-fg-tertiary'"
          >
            {{ tweetWeight(seg.text) }}/{{ xSpec.maxBodyChars }}
          </span>
        </div>

        <p class="text-body leading-[1.6] whitespace-pre-line text-fg-primary">{{ seg.text }}</p>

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

        <div class="flex items-center justify-between pt-1 pr-4 text-fg-tertiary">
          <MessageCircle class="size-3.5" :stroke-width="1.5" />
          <Repeat2 class="size-3.5" :stroke-width="1.5" />
          <Heart class="size-3.5" :stroke-width="1.5" />
          <Bookmark class="size-3.5" :stroke-width="1.5" />
          <Share class="size-3.5" :stroke-width="1.5" />
        </div>
      </div>
    </div>
  </div>

  <article
    v-else
    class="mx-auto w-full max-w-[432px] overflow-hidden rounded-2xl border border-stroke-default bg-surface-raised shadow-panel"
  >
    <header class="flex items-center justify-between border-b border-stroke-divider/70 px-4 py-3">
      <div class="flex min-w-0 items-center gap-2.5">
        <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-muted text-fg-primary">
          <SpacePublishPlatformMark :platform-id="platformId" class="size-4" />
        </span>
        <div class="min-w-0">
          <p class="truncate text-caption font-semibold text-fg-primary">
            {{ t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]) }}
          </p>
          <p v-if="payload.subreddit" class="truncate text-caption-sm text-fg-tertiary">
            {{ payload.subreddit }}
          </p>
        </div>
      </div>
      <span class="rounded-full bg-surface-muted px-2 py-0.5 text-caption-sm text-fg-tertiary tabular-nums">
        {{ payload.plainText.length }}
      </span>
    </header>

    <div class="space-y-3 px-5 py-4">
      <h3 v-if="payload.title" class="text-[17px] leading-snug font-semibold text-fg-primary">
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
          class="aspect-square w-full rounded-lg object-cover"
        />
      </div>

      <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5 pt-1 text-caption text-fg-accent">
        <span v-for="tag in payload.tags" :key="tag">#{{ tag }}</span>
      </div>
    </div>

    <footer
      class="flex items-center justify-around border-t border-stroke-divider/70 px-4 py-2.5 text-fg-tertiary"
    >
      <ThumbsUp class="size-3.5" :stroke-width="1.5" />
      <MessageCircle class="size-3.5" :stroke-width="1.5" />
      <Share class="size-3.5" :stroke-width="1.5" />
    </footer>
  </article>
</template>
