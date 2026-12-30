<script setup lang="ts">
import { ChevronLeft, Heart, MessageCircle, Pencil, Share2, Star } from "@lucide/vue";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { PREVIEW_BRAND_COLORS } from "./platform-brand-palette";
import PreviewAuthorAvatar from "./PreviewAuthorAvatar.vue";
import PreviewPhoneVideoStage from "./PreviewPhoneVideoStage.vue";
import { usePreviewAuthor } from "./use-preview-author";

defineProps<{
  payload: PublishDispatchPayload;
  videoAsset: StagedPublishAsset;
  coverImage: StagedPublishAsset | null;
}>();

const { t } = useI18n();
const author = usePreviewAuthor();
const liked = ref(false);
const starred = ref(false);
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-black text-white">
    <div class="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
      <PreviewPhoneVideoStage :video-asset="videoAsset" :cover-image="coverImage" />

      <div
        class="pointer-events-none absolute inset-x-0 top-0 flex h-11 items-center justify-between bg-gradient-to-b from-black/65 to-transparent px-3.5"
      >
        <ChevronLeft class="size-5 text-white drop-shadow" :stroke-width="1.75" />
        <Share2 class="size-4.5 text-white drop-shadow" :stroke-width="1.6" />
      </div>

      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3.5 pt-10 pb-3"
      >
        <div class="flex items-center gap-2">
          <PreviewAuthorAvatar
            size-class="size-7 ring-1 ring-white/40"
            fallback-class="bg-white/15 text-white"
            text-class="text-[11px] font-semibold"
          />
          <span class="truncate text-[13px] font-semibold text-white">
            {{ author.name.value }}
          </span>
          <span
            class="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-fg-on-accent"
            :style="{ backgroundColor: PREVIEW_BRAND_COLORS.xiaohongshu.primary }"
          >
            {{ t("spaces.publishing.preview.follow") }}
          </span>
        </div>

        <p v-if="payload.title" class="mt-2 line-clamp-2 text-[13.5px] leading-snug font-semibold text-white">
          {{ payload.title }}
        </p>
        <p v-if="payload.plainText" class="mt-1 line-clamp-2 text-[12px] leading-relaxed text-white/80">
          {{ payload.plainText }}
        </p>
        <div v-if="payload.tags.length > 0" class="mt-1.5 flex flex-wrap gap-1.5">
          <span v-for="tag in payload.tags.slice(0, 5)" :key="tag" class="text-[11.5px] text-white/90">
            #{{ tag }}
          </span>
        </div>
      </div>
    </div>

    <div
      class="flex h-11 shrink-0 items-center justify-between gap-2.5 border-t border-white/10 bg-surface-stage px-3.5"
    >
      <div
        class="flex h-7.5 flex-1 items-center gap-1.5 rounded-full bg-white/12 px-3 text-[11.5px] text-white/65"
      >
        <Pencil class="size-3 shrink-0 opacity-80" :stroke-width="1.6" />
        <span class="truncate">{{ t("spaces.publishing.preview.saySomething") }}</span>
      </div>
      <div class="flex shrink-0 items-center gap-3 text-[11px] text-white/90">
        <button
          type="button"
          class="flex items-center gap-1 transition-colors"
          :style="liked ? { color: PREVIEW_BRAND_COLORS.xiaohongshu.primary } : undefined"
          @click="liked = !liked"
        >
          <Heart
            class="size-4"
            :stroke-width="1.6"
            :style="liked ? { fill: PREVIEW_BRAND_COLORS.xiaohongshu.primary } : undefined"
          />
          <span>{{ t("spaces.publishing.preview.like") }}</span>
        </button>
        <button
          type="button"
          class="flex items-center gap-1 transition-colors"
          :style="starred ? { color: PREVIEW_BRAND_COLORS.xiaohongshu.star } : undefined"
          @click="starred = !starred"
        >
          <Star
            class="size-4"
            :stroke-width="1.6"
            :style="starred ? { fill: PREVIEW_BRAND_COLORS.xiaohongshu.star } : undefined"
          />
          <span>{{ t("spaces.publishing.preview.collect") }}</span>
        </button>
        <span class="flex items-center gap-1 text-white/80">
          <MessageCircle class="size-4" :stroke-width="1.6" />
          <span>{{ t("spaces.publishing.preview.comment") }}</span>
        </span>
      </div>
    </div>
  </div>
</template>
