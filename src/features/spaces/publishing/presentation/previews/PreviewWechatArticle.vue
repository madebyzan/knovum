<script setup lang="ts">
import { ChevronLeft, Eye, MoreHorizontal, Share2, Star, ThumbsUp } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../../draft-state";
import PreviewAuthorAvatar from "./PreviewAuthorAvatar.vue";
import PreviewCoverBanner from "./PreviewCoverBanner.vue";
import PreviewPhoneChrome from "./PreviewPhoneChrome.vue";
import { usePreviewAuthor } from "./use-preview-author";

const props = defineProps<{
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
  viewportMode: "mobile" | "desktop";
}>();

const { t } = useI18n();
const author = usePreviewAuthor();
const liked = ref(false);
const wowed = ref(false);
const starred = ref(false);

const coverImage = computed(() => props.assets.find((a) => !isVideoAsset(a)) ?? null);
const hasBody = computed(
  () => props.payload.bodyHtml.trim().length > 0 || props.payload.plainText.trim().length > 0,
);
</script>

<template>
  <PreviewPhoneChrome v-if="viewportMode === 'mobile'" width-class="w-[368px]">
    <div
      class="flex h-10 shrink-0 items-center justify-between border-b border-stroke-divider bg-surface-raised px-3.5 text-fg-primary"
    >
      <ChevronLeft class="size-4.5" :stroke-width="1.8" />
      <div class="flex min-w-0 items-center gap-1.5">
        <PreviewAuthorAvatar size-class="size-5" text-class="text-[10px] font-semibold" />
        <span class="truncate text-caption font-medium">
          {{ author.name.value }}
        </span>
      </div>
      <MoreHorizontal class="size-4.5" :stroke-width="1.8" />
    </div>

    <div
      class="min-h-0 flex-1 [scrollbar-width:none] overflow-x-hidden overflow-y-auto bg-surface-raised px-5 py-6 text-fg-primary [&::-webkit-scrollbar]:hidden"
    >
      <h1 class="text-[21px] leading-[1.36] font-semibold tracking-tight text-fg-primary">
        {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
      </h1>

      <div class="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
        <span class="rounded bg-surface-muted px-1.5 py-px text-[11px] text-fg-secondary">
          {{ t("spaces.publishing.preview.original") }}
        </span>
        <span class="font-medium text-fg-accent">
          {{ author.name.value }}
        </span>
        <span class="text-fg-tertiary">{{ t("spaces.publishing.preview.today") }}</span>
      </div>

      <PreviewCoverBanner
        v-if="coverImage"
        :asset="coverImage"
        aspect-class="aspect-[2.35/1]"
        contain-max-height-class="max-h-56"
        frame-class="mt-5 rounded-lg"
      />

      <div v-if="hasBody" class="publish-html-preview mt-5" v-html="payload.bodyHtml" />
      <div v-else class="mt-6 space-y-2.5 py-4">
        <div class="h-2.5 w-11/12 rounded-full bg-surface-muted" />
        <div class="h-2.5 w-full rounded-full bg-surface-muted" />
        <div class="h-2.5 w-4/5 rounded-full bg-surface-muted" />
        <p class="pt-3 text-center text-caption-sm text-fg-tertiary">
          {{ t("spaces.publishing.preview.emptyBodyHint") }}
        </p>
      </div>

      <div
        v-if="payload.tags.length > 0"
        class="mt-6 flex flex-wrap gap-1.5 border-t border-stroke-divider pt-3.5"
      >
        <span
          v-for="tag in payload.tags"
          :key="tag"
          class="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11.5px] text-fg-secondary"
        >
          #{{ tag }}
        </span>
      </div>
    </div>

    <div
      class="flex h-12 shrink-0 items-center justify-between border-t border-stroke-divider bg-surface-raised px-4 text-fg-secondary"
    >
      <div
        class="flex h-7 items-center rounded-full border border-stroke-divider bg-surface-muted px-3 text-[12px] text-fg-tertiary"
      >
        {{ t("spaces.publishing.preview.writeComment") }}
      </div>
      <div class="flex items-center gap-4">
        <button
          type="button"
          :aria-label="t('spaces.publishing.preview.like')"
          class="flex items-center gap-1 text-[11.5px] transition-colors"
          :class="liked ? 'text-fg-accent' : 'hover:text-fg-primary'"
          @click="liked = !liked"
        >
          <ThumbsUp class="size-4" :stroke-width="1.65" />
          <span v-if="liked" class="tabular-nums">1</span>
        </button>
        <button
          type="button"
          :aria-label="t('spaces.publishing.center.metrics.views')"
          class="flex items-center gap-1 text-[11.5px] transition-colors"
          :class="wowed ? 'text-fg-accent' : 'hover:text-fg-primary'"
          @click="wowed = !wowed"
        >
          <Eye class="size-4" :stroke-width="1.65" />
        </button>
        <button
          type="button"
          :aria-label="t('spaces.publishing.preview.collect')"
          class="flex items-center gap-1 text-[11.5px] transition-colors"
          :class="starred ? 'text-fg-accent' : 'hover:text-fg-primary'"
          @click="starred = !starred"
        >
          <Star class="size-4" :stroke-width="1.65" :class="starred ? 'fill-current' : ''" />
        </button>
        <Share2 class="size-4" :stroke-width="1.65" />
      </div>
    </div>
  </PreviewPhoneChrome>

  <article
    v-else
    class="mx-auto w-full max-w-[677px] overflow-hidden rounded-2xl border border-stroke-divider bg-surface-raised px-10 py-10 text-fg-primary shadow-panel"
  >
    <h1 class="text-[26px] leading-[1.35] font-semibold tracking-tight text-fg-primary">
      {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
    </h1>

    <div class="mt-3 flex flex-wrap items-center gap-2.5 text-caption">
      <PreviewAuthorAvatar size-class="size-5.5" text-class="text-[10px] font-semibold" />
      <span class="rounded bg-surface-muted px-1.5 py-px text-caption-sm text-fg-secondary">
        {{ t("spaces.publishing.preview.original") }}
      </span>
      <span class="font-medium text-fg-accent">
        {{ author.name.value }}
      </span>
      <span class="text-fg-tertiary">{{ t("spaces.publishing.preview.today") }}</span>
    </div>

    <PreviewCoverBanner
      v-if="coverImage"
      :asset="coverImage"
      aspect-class="aspect-[2.35/1]"
      contain-max-height-class="max-h-80"
      frame-class="mt-6 rounded-lg"
    />

    <div v-if="hasBody" class="publish-html-preview mt-7" v-html="payload.bodyHtml" />
    <div v-else class="mt-6 space-y-3 py-6">
      <div class="h-3 w-11/12 rounded-full bg-surface-muted" />
      <div class="h-3 w-full rounded-full bg-surface-muted" />
      <div class="h-3 w-3/4 rounded-full bg-surface-muted" />
      <p class="pt-3 text-center text-caption text-fg-tertiary">
        {{ t("spaces.publishing.preview.emptyBodyHint") }}
      </p>
    </div>

    <div v-if="payload.tags.length > 0" class="mt-8 flex flex-wrap gap-2 border-t border-stroke-divider pt-4">
      <span
        v-for="tag in payload.tags"
        :key="tag"
        class="rounded-full bg-surface-muted px-3 py-0.5 text-caption text-fg-secondary"
      >
        #{{ tag }}
      </span>
    </div>
  </article>
</template>
