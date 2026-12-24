<script setup lang="ts">
import { ChevronLeft, MoreHorizontal, Share2, Sparkles, Star, ThumbsUp } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../../draft-state";
import PreviewPhoneChrome from "./PreviewPhoneChrome.vue";

const props = defineProps<{
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
  viewportMode: "mobile" | "desktop";
}>();

const { t } = useI18n();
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
    <div class="flex h-10 shrink-0 items-center justify-between border-b border-stroke-divider/70 px-3.5">
      <ChevronLeft class="size-4.5 text-fg-primary" :stroke-width="1.8" />
      <span class="truncate text-caption font-medium text-fg-primary">
        {{ t("spaces.publishing.preview.wechatAccount") }}
      </span>
      <MoreHorizontal class="size-4.5 text-fg-primary" :stroke-width="1.8" />
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
      <h1 class="text-[21px] leading-[1.38] font-bold tracking-tight text-fg-primary">
        {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
      </h1>

      <div class="mt-2.5 flex flex-wrap items-center gap-2 text-[12.5px]">
        <span class="rounded-[3px] border border-stroke-default px-1.5 py-px text-[10.5px] text-fg-tertiary">
          {{ t("spaces.publishing.preview.original") }}
        </span>
        <span class="font-medium text-[#576B95] dark:text-[#7D90A9]">
          {{ t("spaces.publishing.preview.wechatAccount") }}
        </span>
        <span class="text-fg-tertiary">{{ t("spaces.publishing.preview.today") }}</span>
      </div>

      <div
        v-if="coverImage"
        class="mt-4 overflow-hidden rounded-lg border border-stroke-divider/60 bg-surface-muted"
      >
        <img
          :src="toDesktopAssetUrl(coverImage.assetPath)"
          :alt="coverImage.fileName"
          class="aspect-[2.35/1] w-full object-cover"
        />
      </div>

      <blockquote
        v-if="payload.digest"
        class="mt-4 border-l-2 border-[#07C160]/60 pl-3 text-[13px] leading-relaxed text-fg-secondary"
      >
        {{ payload.digest }}
      </blockquote>

      <div
        v-if="hasBody"
        class="publish-html-preview mt-4 text-[15px] leading-[1.75] text-fg-primary"
        v-html="payload.bodyHtml"
      />
      <div v-else class="mt-6 space-y-2.5 py-4">
        <div class="h-2.5 w-11/12 rounded-full bg-surface-muted" />
        <div class="h-2.5 w-full rounded-full bg-surface-muted" />
        <div class="h-2.5 w-4/5 rounded-full bg-surface-muted" />
        <p class="pt-3 text-center text-caption-sm text-fg-tertiary">
          {{ t("spaces.publishing.preview.emptyBodyHint") }}
        </p>
      </div>

      <div v-if="payload.tags.length > 0" class="mt-5 flex flex-wrap gap-1.5 border-t border-stroke-divider/60 pt-3">
        <span
          v-for="tag in payload.tags"
          :key="tag"
          class="rounded-full bg-[#576B95]/10 px-2.5 py-0.5 text-[11.5px] text-[#576B95] dark:text-[#7D90A9]"
        >
          #{{ tag }}
        </span>
      </div>
    </div>

    <div class="flex h-12 shrink-0 items-center justify-between border-t border-stroke-divider bg-surface-panel px-4 text-fg-secondary">
      <div class="flex h-7 items-center rounded-full bg-surface-muted px-3 text-[12px] text-fg-tertiary">
        {{ t("spaces.publishing.preview.writeComment") }}
      </div>
      <div class="flex items-center gap-4">
        <button
          type="button"
          class="flex items-center gap-1 text-[11.5px] transition-colors"
          :class="liked ? 'text-[#07C160]' : 'hover:text-fg-primary'"
          @click="liked = !liked"
        >
          <ThumbsUp class="size-4" :stroke-width="1.65" />
          <span v-if="liked" class="tabular-nums">1</span>
        </button>
        <button
          type="button"
          class="flex items-center gap-1 text-[11.5px] transition-colors"
          :class="wowed ? 'text-[#FA9D3B]' : 'hover:text-fg-primary'"
          @click="wowed = !wowed"
        >
          <Sparkles class="size-4" :stroke-width="1.65" />
        </button>
        <button
          type="button"
          class="flex items-center gap-1 text-[11.5px] transition-colors"
          :class="starred ? 'text-[#FA9D3B]' : 'hover:text-fg-primary'"
          @click="starred = !starred"
        >
          <Star class="size-4" :stroke-width="1.65" :class="starred ? 'fill-[#FA9D3B]' : ''" />
        </button>
        <Share2 class="size-4" :stroke-width="1.65" />
      </div>
    </div>
  </PreviewPhoneChrome>

  <article
    v-else
    class="mx-auto w-full max-w-[677px] overflow-hidden rounded-2xl border border-stroke-divider bg-surface-raised px-8 py-7 shadow-panel"
  >
    <h1 class="text-[24px] leading-[1.38] font-bold tracking-tight text-fg-primary">
      {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
    </h1>

    <div class="mt-3 flex flex-wrap items-center gap-2.5 text-caption">
      <span class="rounded-[3px] border border-stroke-default px-1.5 py-px text-caption-sm text-fg-tertiary">
        {{ t("spaces.publishing.preview.original") }}
      </span>
      <span class="font-medium text-[#576B95] dark:text-[#7D90A9]">
        {{ t("spaces.publishing.preview.wechatAccount") }}
      </span>
      <span class="text-fg-tertiary">{{ t("spaces.publishing.preview.today") }}</span>
    </div>

    <div v-if="coverImage" class="mt-5 overflow-hidden rounded-xl border border-stroke-divider/60">
      <img
        :src="toDesktopAssetUrl(coverImage.assetPath)"
        :alt="coverImage.fileName"
        class="aspect-[2.35/1] w-full object-cover"
      />
    </div>

    <blockquote
      v-if="payload.digest"
      class="mt-5 border-l-2 border-[#07C160]/60 pl-3.5 text-caption leading-relaxed text-fg-secondary"
    >
      {{ payload.digest }}
    </blockquote>

    <div
      v-if="hasBody"
      class="publish-html-preview mt-5 text-[15.5px] leading-[1.8] text-fg-primary"
      v-html="payload.bodyHtml"
    />
    <div v-else class="mt-6 space-y-3 py-6">
      <div class="h-3 w-11/12 rounded-full bg-surface-muted" />
      <div class="h-3 w-full rounded-full bg-surface-muted" />
      <div class="h-3 w-3/4 rounded-full bg-surface-muted" />
      <p class="pt-3 text-center text-caption text-fg-tertiary">
        {{ t("spaces.publishing.preview.emptyBodyHint") }}
      </p>
    </div>

    <div v-if="payload.tags.length > 0" class="mt-6 flex flex-wrap gap-2 border-t border-stroke-divider pt-4">
      <span
        v-for="tag in payload.tags"
        :key="tag"
        class="rounded-full bg-[#576B95]/10 px-2.5 py-0.5 text-caption text-[#576B95] dark:text-[#7D90A9]"
      >
        #{{ tag }}
      </span>
    </div>
  </article>
</template>
