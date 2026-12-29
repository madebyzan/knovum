<script setup lang="ts">
import { ChevronDown, ChevronUp, Heart, MessageSquare, Share2, Star } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../../draft-state";
import { PREVIEW_BRAND_COLORS } from "./platform-brand-palette";
import PreviewAuthorAvatar from "./PreviewAuthorAvatar.vue";
import PreviewCoverBanner from "./PreviewCoverBanner.vue";
import { usePreviewAuthor } from "./use-preview-author";

const props = defineProps<{
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
  viewportMode: "mobile" | "desktop";
}>();

const { t } = useI18n();
const author = usePreviewAuthor();
const vote = ref<0 | 1 | -1>(0);

const coverImage = computed(() => props.assets.find((a) => !isVideoAsset(a)) ?? null);
const hasBody = computed(
  () => props.payload.bodyHtml.trim().length > 0 || props.payload.plainText.trim().length > 0,
);
const containerClass = computed(() => (props.viewportMode === "mobile" ? "max-w-[376px]" : "max-w-[680px]"));
</script>

<template>
  <article
    class="mx-auto w-full overflow-hidden rounded-2xl border border-stroke-divider bg-surface-raised shadow-panel"
    :class="containerClass"
  >
    <div class="flex h-11 items-center justify-between border-b border-stroke-divider/70 px-5">
      <div class="flex items-center gap-2">
        <span
          class="text-[15px] font-bold tracking-tight"
          :style="{ color: PREVIEW_BRAND_COLORS.zhihu.primary }"
        >
          {{ t("spaces.publishing.platforms.zhihu") }}
        </span>
        <span class="h-3.5 w-px bg-stroke-divider" />
        <span class="text-caption text-fg-secondary">{{ t("spaces.publishing.preview.zhihuColumn") }}</span>
      </div>
      <span
        class="rounded-full px-3 py-0.5 text-caption-sm font-medium"
        :style="{
          backgroundColor: PREVIEW_BRAND_COLORS.zhihu.primaryTint,
          color: PREVIEW_BRAND_COLORS.zhihu.primary,
        }"
      >
        + {{ t("spaces.publishing.preview.follow") }}
      </span>
    </div>

    <PreviewCoverBanner
      v-if="coverImage"
      :asset="coverImage"
      aspect-class="aspect-video"
      contain-max-height-class="max-h-72"
      frame-class="border-b border-stroke-divider/60"
    />

    <div class="space-y-4 px-6 py-5">
      <h1 class="text-[22px] leading-[1.35] font-bold tracking-tight text-fg-primary">
        {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
      </h1>

      <div class="flex items-center gap-2.5">
        <PreviewAuthorAvatar size-class="size-9" rounded-class="rounded-md" />
        <div class="min-w-0">
          <p class="truncate text-caption font-semibold text-fg-primary">
            {{ author.name.value }}
          </p>
          <p class="truncate text-caption-sm text-fg-tertiary">
            {{ t("spaces.publishing.preview.authorBio") }}
          </p>
        </div>
      </div>

      <div
        v-if="hasBody"
        class="publish-html-preview text-[15px] leading-[1.78] text-fg-primary"
        v-html="payload.bodyHtml"
      />
      <div v-else class="space-y-2.5 py-4">
        <div class="h-2.5 w-11/12 rounded-full bg-surface-muted" />
        <div class="h-2.5 w-full rounded-full bg-surface-muted" />
        <div class="h-2.5 w-3/4 rounded-full bg-surface-muted" />
        <p class="pt-2 text-center text-caption-sm text-fg-tertiary">
          {{ t("spaces.publishing.preview.emptyBodyHint") }}
        </p>
      </div>

      <div v-if="payload.tags.length > 0" class="flex flex-wrap gap-1.5 pt-1">
        <span
          v-for="tag in payload.tags"
          :key="tag"
          class="rounded-full px-2.5 py-0.5 text-caption-sm"
          :style="{
            backgroundColor: PREVIEW_BRAND_COLORS.zhihu.primaryTint,
            color: PREVIEW_BRAND_COLORS.zhihu.primary,
          }"
        >
          {{ tag }}
        </span>
      </div>
    </div>

    <div
      class="flex flex-wrap items-center justify-between gap-2 border-t border-stroke-divider/70 px-6 py-3 text-caption text-fg-secondary"
    >
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1 rounded-l-md px-3 font-medium transition-colors"
          :class="vote === 1 ? 'text-fg-on-accent' : ''"
          :style="
            vote === 1
              ? { backgroundColor: PREVIEW_BRAND_COLORS.zhihu.primary }
              : {
                  backgroundColor: PREVIEW_BRAND_COLORS.zhihu.primaryTint,
                  color: PREVIEW_BRAND_COLORS.zhihu.primary,
                }
          "
          @click="vote = vote === 1 ? 0 : 1"
        >
          <ChevronUp class="size-4" :stroke-width="2.2" />
          <span class="tabular-nums">{{ t("spaces.publishing.preview.upvote") }} {{ 42 + vote }}</span>
        </button>
        <button
          type="button"
          :aria-label="t('spaces.publishing.preview.downvote')"
          class="grid h-8 w-8 place-items-center rounded-r-md transition-opacity hover:opacity-85"
          :class="vote === -1 ? 'text-fg-on-accent' : ''"
          :style="
            vote === -1
              ? { backgroundColor: PREVIEW_BRAND_COLORS.zhihu.primary }
              : {
                  backgroundColor: PREVIEW_BRAND_COLORS.zhihu.primaryTint,
                  color: PREVIEW_BRAND_COLORS.zhihu.primary,
                }
          "
          @click="vote = vote === -1 ? 0 : -1"
        >
          <ChevronDown class="size-4" :stroke-width="2.2" />
        </button>
      </div>

      <div class="flex items-center gap-4 text-caption-sm text-fg-tertiary">
        <span class="inline-flex items-center gap-1"
          ><MessageSquare class="size-3.5" /> {{ t("spaces.publishing.preview.comment") }}</span
        >
        <span class="inline-flex items-center gap-1"
          ><Share2 class="size-3.5" /> {{ t("spaces.publishing.preview.share") }}</span
        >
        <span class="inline-flex items-center gap-1"
          ><Star class="size-3.5" /> {{ t("spaces.publishing.preview.collect") }}</span
        >
        <span class="inline-flex items-center gap-1"
          ><Heart class="size-3.5" /> {{ t("spaces.publishing.preview.like") }}</span
        >
      </div>
    </div>
  </article>
</template>
