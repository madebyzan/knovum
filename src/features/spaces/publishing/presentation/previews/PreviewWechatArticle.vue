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
    <div class="flex h-10 shrink-0 items-center justify-between border-b border-stroke-divider/70 bg-[#FFFFFF] px-3.5 text-[#1A1918]">
      <ChevronLeft class="size-4.5" :stroke-width="1.8" />
      <span class="truncate text-caption font-medium">
        {{ t("spaces.publishing.preview.wechatAccount") }}
      </span>
      <MoreHorizontal class="size-4.5" :stroke-width="1.8" />
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto bg-[#FFFFFF] px-5 py-5 text-[#1A1918]">
      <h1 class="font-serif text-[21px] leading-[1.4] font-bold tracking-[0.02em] text-[#1A1918]">
        {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
      </h1>

      <div class="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
        <span class="rounded-[3px] border border-[#E8E3DA] bg-[#FAF8F5] px-1.5 py-px text-[10.5px] text-[#6B665E]">
          {{ t("spaces.publishing.preview.original") }}
        </span>
        <span class="font-medium text-[#576B95]">
          {{ t("spaces.publishing.preview.wechatAccount") }}
        </span>
        <span class="text-[#9A948B]">{{ t("spaces.publishing.preview.today") }}</span>
      </div>

      <div
        v-if="coverImage"
        class="mt-4 overflow-hidden rounded-md border border-[#E8E3DA] bg-[#FAF8F5] p-1"
      >
        <img
          :src="toDesktopAssetUrl(coverImage.assetPath)"
          :alt="coverImage.fileName"
          class="aspect-[2.35/1] w-full rounded-[4px] object-cover"
        />
      </div>

      <blockquote
        v-if="payload.digest"
        class="mt-4 border-y border-[#E8E3DA] bg-[#FAF8F5] px-3.5 py-3 text-[13px] leading-[1.75] text-[#524E47]"
      >
        <span class="mr-1.5 font-mono text-[10px] font-bold tracking-[0.14em] text-[#C84B31] uppercase">
          ABSTRACT
        </span>
        {{ payload.digest }}
      </blockquote>

      <div v-if="hasBody" class="publish-html-preview mt-4" v-html="payload.bodyHtml" />
      <div v-else class="mt-6 space-y-2.5 py-4">
        <div class="h-2.5 w-11/12 rounded-full bg-[#F2EFE9]" />
        <div class="h-2.5 w-full rounded-full bg-[#F2EFE9]" />
        <div class="h-2.5 w-4/5 rounded-full bg-[#F2EFE9]" />
        <p class="pt-3 text-center text-caption-sm text-[#9A948B]">
          {{ t("spaces.publishing.preview.emptyBodyHint") }}
        </p>
      </div>

      <div v-if="payload.tags.length > 0" class="mt-6 flex flex-wrap gap-1.5 border-t border-[#E8E3DA] pt-3.5">
        <span
          v-for="tag in payload.tags"
          :key="tag"
          class="rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-[11.5px] text-[#576B95] ring-1 ring-[#E8E3DA]"
        >
          #{{ tag }}
        </span>
      </div>
    </div>

    <div class="flex h-12 shrink-0 items-center justify-between border-t border-[#E8E3DA] bg-[#FAF8F5] px-4 text-[#6B665E]">
      <div class="flex h-7 items-center rounded-full border border-[#E8E3DA] bg-[#FFFFFF] px-3 text-[12px] text-[#9A948B]">
        {{ t("spaces.publishing.preview.writeComment") }}
      </div>
      <div class="flex items-center gap-4">
        <button
          type="button"
          class="flex items-center gap-1 text-[11.5px] transition-colors"
          :class="liked ? 'text-[#C84B31]' : 'hover:text-[#1A1918]'"
          @click="liked = !liked"
        >
          <ThumbsUp class="size-4" :stroke-width="1.65" />
          <span v-if="liked" class="tabular-nums">1</span>
        </button>
        <button
          type="button"
          class="flex items-center gap-1 text-[11.5px] transition-colors"
          :class="wowed ? 'text-[#D9A84E]' : 'hover:text-[#1A1918]'"
          @click="wowed = !wowed"
        >
          <Sparkles class="size-4" :stroke-width="1.65" />
        </button>
        <button
          type="button"
          class="flex items-center gap-1 text-[11.5px] transition-colors"
          :class="starred ? 'text-[#D9A84E]' : 'hover:text-[#1A1918]'"
          @click="starred = !starred"
        >
          <Star class="size-4" :stroke-width="1.65" :class="starred ? 'fill-[#D9A84E]' : ''" />
        </button>
        <Share2 class="size-4" :stroke-width="1.65" />
      </div>
    </div>
  </PreviewPhoneChrome>

  <article
    v-else
    class="mx-auto w-full max-w-[677px] overflow-hidden rounded-2xl border border-[#E8E3DA] bg-[#FFFFFF] px-10 py-9 text-[#1A1918] shadow-panel"
  >
    <h1 class="font-serif text-[25px] leading-[1.4] font-bold tracking-[0.02em] text-[#1A1918]">
      {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
    </h1>

    <div class="mt-3 flex flex-wrap items-center gap-2.5 text-caption">
      <span class="rounded-[3px] border border-[#E8E3DA] bg-[#FAF8F5] px-1.5 py-px text-caption-sm text-[#6B665E]">
        {{ t("spaces.publishing.preview.original") }}
      </span>
      <span class="font-medium text-[#576B95]">
        {{ t("spaces.publishing.preview.wechatAccount") }}
      </span>
      <span class="text-[#9A948B]">{{ t("spaces.publishing.preview.today") }}</span>
    </div>

    <div v-if="coverImage" class="mt-5 overflow-hidden rounded-lg border border-[#E8E3DA] bg-[#FAF8F5] p-1.5">
      <img
        :src="toDesktopAssetUrl(coverImage.assetPath)"
        :alt="coverImage.fileName"
        class="aspect-[2.35/1] w-full rounded-[4px] object-cover"
      />
    </div>

    <blockquote
      v-if="payload.digest"
      class="mt-5 border-y border-[#E8E3DA] bg-[#FAF8F5] px-4 py-3.5 text-caption leading-[1.8] text-[#524E47]"
    >
      <span class="mr-2 font-mono text-[10.5px] font-bold tracking-[0.14em] text-[#C84B31] uppercase">
        ABSTRACT
      </span>
      {{ payload.digest }}
    </blockquote>

    <div v-if="hasBody" class="publish-html-preview mt-6" v-html="payload.bodyHtml" />
    <div v-else class="mt-6 space-y-3 py-6">
      <div class="h-3 w-11/12 rounded-full bg-[#F2EFE9]" />
      <div class="h-3 w-full rounded-full bg-[#F2EFE9]" />
      <div class="h-3 w-3/4 rounded-full bg-[#F2EFE9]" />
      <p class="pt-3 text-center text-caption text-[#9A948B]">
        {{ t("spaces.publishing.preview.emptyBodyHint") }}
      </p>
    </div>

    <div v-if="payload.tags.length > 0" class="mt-7 flex flex-wrap gap-2 border-t border-[#E8E3DA] pt-4">
      <span
        v-for="tag in payload.tags"
        :key="tag"
        class="rounded-full bg-[#FAF8F5] px-3 py-0.5 text-caption text-[#576B95] ring-1 ring-[#E8E3DA]"
      >
        #{{ tag }}
      </span>
    </div>
  </article>
</template>
