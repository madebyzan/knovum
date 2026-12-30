<script setup lang="ts">
import { Film, RefreshCw, X } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { resolveVideoPosterUrl } from "./previews/media-aspect";

defineProps<{
  video: StagedPublishAsset;
  cover?: StagedPublishAsset | undefined;
  pickingMedia?: boolean;
}>();

const emit = defineEmits<{ remove: []; replace: [] }>();
const { t } = useI18n();

function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatSizeMb(bytes: number): string {
  return bytes ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : "";
}
</script>

<template>
  <div class="group relative overflow-hidden rounded-xl border border-stroke-divider bg-surface-stage">
    <video
      :src="toDesktopAssetUrl(video.assetPath)"
      :poster="resolveVideoPosterUrl(video, cover)"
      controls
      playsinline
      preload="metadata"
      class="max-h-48 min-h-28 w-full object-contain"
    />
    <div
      class="pointer-events-none absolute top-2 left-2 flex max-w-[calc(100%-5.25rem)] items-center gap-1.5 rounded-full bg-surface-stage/80 px-2.5 py-0.5 text-caption-sm font-medium text-fg-on-image backdrop-blur-xs"
    >
      <Film class="size-3 shrink-0" :stroke-width="1.6" />
      <span class="min-w-0 truncate">{{ video.fileName }}</span>
      <span v-if="video.durationSeconds" class="shrink-0 tabular-nums opacity-80">
        · {{ formatDuration(video.durationSeconds) }}
      </span>
      <span v-if="video.byteSize" class="shrink-0 tabular-nums opacity-70">
        · {{ formatSizeMb(video.byteSize) }}
      </span>
    </div>
    <div
      class="invisible absolute top-2 right-2 flex items-center gap-1 group-focus-within:visible group-hover:visible"
    >
      <UiTooltip :text="t('spaces.publishing.media.replaceVideo')" side="top">
        <button
          type="button"
          :disabled="pickingMedia"
          class="grid size-6 place-items-center rounded-full bg-surface-stage/80 text-fg-on-image hover:bg-surface-stage focus-visible:opacity-100 disabled:opacity-40"
          :aria-label="t('spaces.publishing.media.replaceVideo')"
          @click="emit('replace')"
        >
          <RefreshCw class="size-3" :stroke-width="1.75" />
        </button>
      </UiTooltip>
      <button
        type="button"
        class="grid size-6 place-items-center rounded-full bg-surface-stage/80 text-fg-on-image hover:bg-surface-stage focus-visible:opacity-100"
        :aria-label="t('common.remove')"
        @click="emit('remove')"
      >
        <X class="size-3.5" :stroke-width="1.6" />
      </button>
    </div>
  </div>
</template>
