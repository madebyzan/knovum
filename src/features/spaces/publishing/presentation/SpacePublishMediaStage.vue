<script setup lang="ts">
import { Film, ImagePlus, LayoutGrid, Plus, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../draft-state";

const props = defineProps<{
  assets: readonly StagedPublishAsset[];
  supportsCards: boolean;
  hasCardSlides: boolean;
  pickingMedia: boolean;
  sectionLabel?: string;
  ratioHint?: string;
  maxImages?: number;
  needsImageHint?: boolean;
}>();

const emit = defineEmits<{
  pickMedia: [];
  removeAsset: [assetId: string];
  openCards: [];
}>();

const { t } = useI18n();

const videoAssets = computed(() => props.assets.filter(isVideoAsset));
const imageAssets = computed(() => props.assets.filter((a) => !isVideoAsset(a)));

function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatSizeMb(bytes: number): string {
  if (!bytes) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
</script>

<template>
  <section class="space-y-2.5 border-t border-stroke-divider pt-3">
    <div v-if="sectionLabel || ratioHint" class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <span v-if="sectionLabel" class="text-caption-sm font-medium text-fg-secondary">
          {{ sectionLabel }}
        </span>
        <span v-if="ratioHint" class="text-caption-sm text-fg-tertiary">
          {{ ratioHint }}
        </span>
      </div>
      <span
        v-if="maxImages && imageAssets.length > 0"
        class="text-caption-sm tabular-nums"
        :class="imageAssets.length > maxImages ? 'font-medium text-fg-danger' : 'text-fg-tertiary'"
      >
        {{ imageAssets.length }}/{{ maxImages }}
      </span>
      <span v-else-if="needsImageHint && assets.length === 0" class="text-caption-sm text-fg-warning">
        {{ t("spaces.publishing.validation.xiaohongshuNeedsImage") }}
      </span>
    </div>

    <div
      v-for="video in videoAssets"
      :key="video.assetId"
      class="group relative overflow-hidden rounded-xl bg-surface-inverse"
    >
      <video
        :src="toDesktopAssetUrl(video.assetPath)"
        :poster="video.thumbnailPath ? toDesktopAssetUrl(video.thumbnailPath) : undefined"
        controls
        playsinline
        preload="metadata"
        class="max-h-60 w-full object-contain"
      />
      <div
        class="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-surface-inverse/75 px-2.5 py-0.5 text-caption-sm font-medium text-fg-inverse backdrop-blur-xs"
      >
        <Film class="size-3" :stroke-width="1.6" />
        <span class="max-w-48 truncate">{{ video.fileName }}</span>
        <span v-if="video.durationSeconds" class="tabular-nums opacity-80">
          · {{ formatDuration(video.durationSeconds) }}
        </span>
        <span v-if="video.byteSize" class="tabular-nums opacity-70">
          · {{ formatSizeMb(video.byteSize) }}
        </span>
      </div>
      <button
        type="button"
        class="absolute top-2.5 right-2.5 grid size-6 place-items-center rounded-full bg-surface-inverse/75 text-fg-inverse opacity-0 transition-opacity duration-120 group-hover:opacity-100 hover:bg-surface-inverse"
        :aria-label="t('common.remove')"
        @click="emit('removeAsset', video.assetId)"
      >
        <X class="size-3.5" :stroke-width="1.7" />
      </button>
    </div>

    <div v-if="imageAssets.length > 0" class="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none">
      <div
        v-for="img in imageAssets"
        :key="img.assetId"
        class="group relative size-16 shrink-0 overflow-hidden rounded-lg border border-stroke-divider bg-surface-muted transition-transform duration-150 ease-standard hover:scale-[1.02]"
      >
        <img :src="toDesktopAssetUrl(img.assetPath)" :alt="img.fileName" class="size-full object-cover" />
        <button
          type="button"
          class="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-surface-inverse/80 text-fg-inverse opacity-0 transition-opacity duration-120 group-hover:opacity-100"
          :aria-label="t('common.remove')"
          @click="emit('removeAsset', img.assetId)"
        >
          <X class="size-3" :stroke-width="1.7" />
        </button>
      </div>

      <button
        v-if="!maxImages || imageAssets.length < maxImages"
        type="button"
        :disabled="pickingMedia"
        class="grid size-16 shrink-0 place-items-center rounded-lg border border-dashed border-stroke-default text-fg-tertiary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
        :title="t('spaces.publishing.media.addMedia')"
        :aria-label="t('spaces.publishing.media.addMedia')"
        @click="emit('pickMedia')"
      >
        <Plus class="size-4" :stroke-width="1.55" />
      </button>
    </div>

    <div v-else class="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        :disabled="pickingMedia"
        class="inline-flex h-7 items-center gap-1.5 rounded-md border border-dashed border-stroke-default px-2.5 text-caption text-fg-secondary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
        @click="emit('pickMedia')"
      >
        <ImagePlus class="size-3.5" :stroke-width="1.55" />
        <span>{{ t("spaces.publishing.media.addMedia") }}</span>
      </button>

      <button
        v-if="supportsCards && !hasCardSlides"
        type="button"
        class="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-caption text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
        @click="emit('openCards')"
      >
        <LayoutGrid class="size-3.5" :stroke-width="1.55" />
        <span>{{ t("spaces.publishing.media.createCards") }}</span>
      </button>
    </div>
  </section>
</template>
