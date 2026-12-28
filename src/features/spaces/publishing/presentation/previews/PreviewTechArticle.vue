<script setup lang="ts">
import { Bookmark, MessageSquare, Share2, Star, ThumbsDown, ThumbsUp } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { PublishDispatchPayload } from "../../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../../draft-state";
import { PREVIEW_BRAND_COLORS } from "./platform-brand-palette";

const props = defineProps<{
  platformId: SocialPlatformId;
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
  viewportMode: "mobile" | "desktop";
}>();

const { t } = useI18n();
const liked = ref(false);
const starred = ref(false);
const { juejin, csdn } = PREVIEW_BRAND_COLORS;

const coverImage = computed(() => props.assets.find((a) => !isVideoAsset(a)) ?? null);
const hasBody = computed(
  () => props.payload.bodyHtml.trim().length > 0 || props.payload.plainText.trim().length > 0,
);
const readMinutes = computed(() => Math.max(1, Math.ceil(props.payload.plainText.length / 400)));
const containerClass = computed(() => (props.viewportMode === "mobile" ? "max-w-[376px]" : "max-w-[680px]"));
const juejinActiveStyle = (active: boolean) =>
  active ? { borderColor: juejin.primaryBorder, color: juejin.primary } : undefined;
</script>

<template>
  <!-- 掘金 -->
  <div v-if="platformId === 'juejin'" class="mx-auto flex w-full items-start gap-3" :class="containerClass">
    <div v-if="viewportMode === 'desktop'" class="sticky top-6 hidden shrink-0 flex-col gap-2.5 sm:flex">
      <button
        type="button"
        class="grid size-10 place-items-center rounded-full border border-stroke-divider bg-surface-raised shadow-control transition-colors"
        :class="liked ? '' : 'text-fg-secondary hover:text-fg-primary'"
        :style="juejinActiveStyle(liked)"
        @click="liked = !liked"
      >
        <ThumbsUp class="size-4" :stroke-width="1.65" />
      </button>
      <div
        class="grid size-10 place-items-center rounded-full border border-stroke-divider bg-surface-raised text-fg-secondary shadow-control"
      >
        <MessageSquare class="size-4" :stroke-width="1.65" />
      </div>
      <button
        type="button"
        class="grid size-10 place-items-center rounded-full border border-stroke-divider bg-surface-raised shadow-control transition-colors"
        :class="starred ? '' : 'text-fg-secondary hover:text-fg-primary'"
        :style="juejinActiveStyle(starred)"
        @click="starred = !starred"
      >
        <Bookmark
          class="size-4"
          :stroke-width="1.65"
          :style="starred ? { fill: juejin.primary } : undefined"
        />
      </button>
      <div
        class="grid size-10 place-items-center rounded-full border border-stroke-divider bg-surface-raised text-fg-secondary shadow-control"
      >
        <Share2 class="size-4" :stroke-width="1.65" />
      </div>
    </div>

    <article
      class="min-w-0 flex-1 overflow-hidden rounded-2xl border border-stroke-divider bg-surface-raised shadow-panel"
    >
      <div class="space-y-4 px-6 py-5">
        <h1 class="text-[24px] leading-[1.35] font-bold tracking-tight text-fg-primary">
          {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
        </h1>

        <div class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2.5">
            <div
              class="grid size-9 shrink-0 place-items-center rounded-full text-caption font-semibold"
              :style="{ backgroundColor: juejin.primaryTint, color: juejin.primary }"
            >
              K
            </div>
            <div class="min-w-0">
              <p class="truncate text-caption font-medium text-fg-primary">
                {{ t("spaces.publishing.preview.authorName") }}
              </p>
              <p class="truncate text-caption-sm text-fg-tertiary tabular-nums">
                {{ t("spaces.publishing.preview.justNow") }} ·
                {{ t("spaces.publishing.preview.readMinutes", { minutes: readMinutes }) }}
              </p>
            </div>
          </div>
          <span
            class="shrink-0 rounded-md border px-3 py-1 text-caption-sm font-medium"
            :style="{
              borderColor: juejin.primaryBorder,
              backgroundColor: juejin.primarySubtle,
              color: juejin.primary,
            }"
          >
            + {{ t("spaces.publishing.preview.follow") }}
          </span>
        </div>

        <div
          v-if="coverImage"
          class="overflow-hidden rounded-xl border border-stroke-divider/60 bg-surface-muted"
        >
          <img
            :src="toDesktopAssetUrl(coverImage.assetPath)"
            :alt="coverImage.fileName"
            class="aspect-video w-full object-cover"
          />
        </div>

        <p
          v-if="payload.digest"
          class="rounded-lg bg-surface-muted/70 px-3.5 py-2.5 text-caption leading-relaxed text-fg-secondary"
        >
          {{ payload.digest }}
        </p>

        <div
          v-if="hasBody"
          class="publish-html-preview text-[15px] leading-[1.78] text-fg-primary"
          v-html="payload.bodyHtml"
        />
        <div v-else class="space-y-2.5 py-4">
          <div class="h-2.5 w-11/12 rounded-full bg-surface-muted" />
          <div class="h-2.5 w-full rounded-full bg-surface-muted" />
          <div class="h-2.5 w-2/3 rounded-full bg-surface-muted" />
          <p class="pt-2 text-center text-caption-sm text-fg-tertiary">
            {{ t("spaces.publishing.preview.emptyBodyHint") }}
          </p>
        </div>

        <div
          v-if="payload.tags.length > 0"
          class="flex flex-wrap items-center gap-1.5 border-t border-stroke-divider/70 pt-4"
        >
          <span class="text-caption-sm text-fg-tertiary">{{ t("spaces.publishing.preview.tagsLabel") }}</span>
          <span
            v-for="tag in payload.tags"
            :key="tag"
            class="rounded-md bg-surface-control px-2.5 py-0.5 text-caption-sm text-fg-secondary"
          >
            {{ tag }}
          </span>
        </div>
      </div>

      <div
        v-if="viewportMode === 'mobile'"
        class="flex items-center justify-around border-t border-stroke-divider py-2.5 text-caption-sm text-fg-secondary"
      >
        <span class="inline-flex items-center gap-1"
          ><ThumbsUp class="size-3.5" /> {{ t("spaces.publishing.preview.like") }}</span
        >
        <span class="inline-flex items-center gap-1"
          ><MessageSquare class="size-3.5" /> {{ t("spaces.publishing.preview.comment") }}</span
        >
        <span class="inline-flex items-center gap-1"
          ><Bookmark class="size-3.5" /> {{ t("spaces.publishing.preview.collect") }}</span
        >
        <span class="inline-flex items-center gap-1"
          ><Share2 class="size-3.5" /> {{ t("spaces.publishing.preview.share") }}</span
        >
      </div>
    </article>
  </div>

  <!-- CSDN -->
  <article
    v-else
    class="mx-auto w-full overflow-hidden rounded-2xl border border-stroke-divider bg-surface-raised shadow-panel"
    :class="containerClass"
  >
    <div class="space-y-4 px-6 py-5">
      <h1 class="text-[23px] leading-[1.36] font-bold tracking-tight text-fg-primary">
        {{ payload.title || t("spaces.publishing.composer.titlePlaceholder") }}
      </h1>

      <div class="flex flex-wrap items-center gap-2 rounded-lg bg-surface-muted/80 px-3 py-2 text-caption-sm">
        <span
          class="rounded-sm px-1.5 py-0.5 font-medium"
          :style="{ backgroundColor: csdn.primaryTint, color: csdn.primary }"
        >
          {{ t("spaces.publishing.preview.original") }}
        </span>
        <span class="font-medium text-fg-primary">{{ t("spaces.publishing.preview.authorName") }}</span>
        <span class="text-fg-tertiary">{{ t("spaces.publishing.preview.publishedJustNow") }}</span>
      </div>

      <div
        v-if="coverImage"
        class="overflow-hidden rounded-xl border border-stroke-divider/60 bg-surface-muted"
      >
        <img
          :src="toDesktopAssetUrl(coverImage.assetPath)"
          :alt="coverImage.fileName"
          class="aspect-video w-full object-cover"
        />
      </div>

      <p
        v-if="payload.digest"
        class="border-l-2 pl-3 text-caption leading-relaxed text-fg-secondary"
        :style="{ borderLeftColor: csdn.primaryBorder }"
      >
        {{ payload.digest }}
      </p>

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

      <div
        v-if="payload.tags.length > 0"
        class="flex flex-wrap items-center gap-1.5 border-t border-stroke-divider/70 pt-3"
      >
        <span class="text-caption-sm text-fg-tertiary">{{ t("spaces.publishing.preview.articleTags") }}</span>
        <span
          v-for="tag in payload.tags"
          :key="tag"
          class="rounded-sm px-2 py-0.5 text-caption-sm"
          :style="{ backgroundColor: csdn.tagBg, color: csdn.tagText }"
        >
          {{ tag }}
        </span>
      </div>
    </div>

    <div
      class="flex flex-wrap items-center justify-between gap-2 border-t border-stroke-divider bg-surface-panel px-6 py-3 text-caption-sm text-fg-secondary"
    >
      <div class="flex items-center gap-2">
        <span class="font-medium text-fg-primary">{{ t("spaces.publishing.preview.authorName") }}</span>
        <span
          class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
          :style="{ borderColor: csdn.primary, color: csdn.primary }"
        >
          + {{ t("spaces.publishing.preview.follow") }}
        </span>
      </div>
      <div class="flex items-center gap-4">
        <span class="inline-flex items-center gap-1"
          ><ThumbsUp class="size-3.5" /> {{ t("spaces.publishing.preview.like") }}</span
        >
        <span class="inline-flex items-center gap-1"><ThumbsDown class="size-3.5" /></span>
        <span class="inline-flex items-center gap-1"
          ><Star class="size-3.5" /> {{ t("spaces.publishing.preview.collect") }}</span
        >
        <span class="inline-flex items-center gap-1"
          ><MessageSquare class="size-3.5" /> {{ t("spaces.publishing.preview.comment") }}</span
        >
      </div>
    </div>
  </article>
</template>
