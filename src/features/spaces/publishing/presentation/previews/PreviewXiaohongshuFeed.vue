<script setup lang="ts">
import { ChevronDown, Heart, ImageOff, Menu, Play, Plus, Search } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import { PREVIEW_BRAND_COLORS } from "./platform-brand-palette";
import PreviewAuthorAvatar from "./PreviewAuthorAvatar.vue";
import { usePreviewAuthor } from "./use-preview-author";

defineProps<{
  coverSrc: string | null;
  coverStyle: Record<string, string>;
  title: string;
  isVideo?: boolean;
}>();

const emit = defineEmits<{ imageLoad: [event: Event] }>();
const { t } = useI18n();
const author = usePreviewAuthor();
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex h-10 shrink-0 items-center justify-between px-4 text-[13px]">
      <Menu class="size-4 text-fg-secondary" :stroke-width="1.7" />
      <div class="flex items-center gap-4">
        <span class="text-fg-tertiary">{{ t("spaces.publishing.preview.follow") }}</span>
        <span class="relative font-semibold text-fg-primary">
          {{ t("spaces.publishing.preview.discover") }}
          <span
            class="absolute -bottom-1 left-1/2 h-0.5 w-4 -translate-x-1/2 rounded-full"
            :style="{ backgroundColor: PREVIEW_BRAND_COLORS.xiaohongshu.primary }"
          />
        </span>
        <span class="text-fg-tertiary">{{ t("spaces.publishing.preview.nearby") }}</span>
      </div>
      <Search class="size-4 text-fg-secondary" :stroke-width="1.7" />
    </div>

    <div
      class="flex h-8 shrink-0 items-center justify-between border-b border-stroke-divider/50 px-4 text-[11.5px] text-fg-tertiary"
    >
      <div class="flex items-center gap-3.5 overflow-hidden">
        <span class="font-medium text-fg-primary">{{ t("spaces.publishing.preview.recommended") }}</span>
        <span>{{ t("spaces.publishing.preview.live") }}</span>
        <span>{{ t("spaces.publishing.preview.shortDrama") }}</span>
        <span>{{ t("spaces.publishing.preview.travel") }}</span>
      </div>
      <ChevronDown class="size-3.5 shrink-0 opacity-60" :stroke-width="1.7" />
    </div>

    <div
      class="min-h-0 flex-1 [scrollbar-width:none] overflow-x-hidden overflow-y-auto bg-surface-muted/45 p-2 [&::-webkit-scrollbar]:hidden"
    >
      <div class="grid grid-cols-2 items-start gap-2">
        <div class="space-y-2">
          <div class="overflow-hidden rounded-lg bg-surface-raised shadow-xs">
            <div class="relative w-full overflow-hidden bg-surface-muted" :style="coverStyle">
              <img
                v-if="coverSrc"
                :src="coverSrc"
                :alt="title"
                class="size-full object-cover"
                @load="emit('imageLoad', $event)"
              />
              <div v-else class="grid size-full place-items-center text-fg-tertiary/60">
                <ImageOff class="size-6" :stroke-width="1.4" />
              </div>
              <span
                v-if="isVideo"
                aria-hidden="true"
                class="absolute top-2 right-2 grid size-5.5 place-items-center rounded-full bg-black/50 text-white backdrop-blur-xs"
              >
                <Play class="ml-0.5 size-2.5 fill-current" />
              </span>
            </div>
            <div class="space-y-1.5 p-2">
              <p class="line-clamp-2 text-[12px] leading-[1.38] font-medium text-fg-primary">
                {{ title || t("spaces.publishing.composer.titlePlaceholder") }}
              </p>
              <div class="flex items-center justify-between gap-1 text-[10.5px] text-fg-tertiary">
                <span class="flex min-w-0 items-center gap-1">
                  <PreviewAuthorAvatar size-class="size-3.5" text-class="text-[8px] font-semibold" />
                  <span class="truncate">{{ author.name.value }}</span>
                </span>
                <span class="flex shrink-0 items-center gap-0.5 tabular-nums">
                  <Heart class="size-3" :stroke-width="1.6" /> 0
                </span>
              </div>
            </div>
          </div>

          <div class="overflow-hidden rounded-lg bg-surface-raised">
            <div class="aspect-[3/4] w-full bg-surface-muted/85" />
            <div class="space-y-1.5 p-2">
              <div class="h-2.5 w-4/5 rounded bg-surface-muted" />
              <div class="h-2 w-1/2 rounded bg-surface-muted/70" />
            </div>
          </div>
        </div>

        <div class="space-y-2">
          <div class="overflow-hidden rounded-lg bg-surface-raised">
            <div class="aspect-[4/5] w-full bg-surface-muted/85" />
            <div class="space-y-1.5 p-2">
              <div class="h-2.5 w-3/4 rounded bg-surface-muted" />
              <div class="h-2 w-1/2 rounded bg-surface-muted/70" />
            </div>
          </div>
          <div class="overflow-hidden rounded-lg bg-surface-raised">
            <div class="aspect-[3/4] w-full bg-surface-muted/85" />
            <div class="space-y-1.5 p-2">
              <div class="h-2.5 w-4/5 rounded bg-surface-muted" />
              <div class="h-2 w-1/2 rounded bg-surface-muted/70" />
            </div>
          </div>
        </div>
      </div>
    </div>

    <div
      class="flex h-11 shrink-0 items-center justify-around border-t border-stroke-divider/60 px-3 text-[11.5px] text-fg-tertiary"
    >
      <span class="font-semibold text-fg-primary">{{ t("spaces.publishing.preview.home") }}</span>
      <span>{{ t("spaces.publishing.preview.market") }}</span>
      <span
        class="grid h-6.5 w-8.5 place-items-center rounded-lg text-fg-on-accent"
        :style="{ backgroundColor: PREVIEW_BRAND_COLORS.xiaohongshu.primary }"
      >
        <Plus class="size-4" :stroke-width="2.4" />
      </span>
      <span>{{ t("spaces.publishing.preview.messages") }}</span>
      <span>{{ t("spaces.publishing.preview.me") }}</span>
    </div>
  </div>
</template>
