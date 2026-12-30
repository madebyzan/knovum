<script setup lang="ts">
import { Play, Volume2, VolumeX } from "@lucide/vue";
import { computed, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isLandscapeAsset, resolveVideoPosterUrl } from "./media-aspect";

const props = defineProps<{
  videoAsset: StagedPublishAsset;
  coverImage?: StagedPublishAsset | null | undefined;
}>();

const { t } = useI18n();
const videoRef = useTemplateRef<HTMLVideoElement>("videoRef");
const playing = ref(false);
const muted = ref(false);
const progress = ref(0);

const posterUrl = computed(() => resolveVideoPosterUrl(props.videoAsset, props.coverImage));
const isLandscape = computed(() => isLandscapeAsset(props.videoAsset));

watch(
  () => props.videoAsset.assetId,
  () => {
    playing.value = false;
    progress.value = 0;
  },
);

function togglePlayback() {
  const el = videoRef.value;
  if (!el) return;
  if (el.paused) {
    void el.play().catch(() => undefined);
  } else {
    el.pause();
  }
}

function toggleMute() {
  const el = videoRef.value;
  muted.value = !muted.value;
  if (el) el.muted = muted.value;
}

function handleTimeUpdate() {
  const el = videoRef.value;
  if (!el || !el.duration || !Number.isFinite(el.duration)) return;
  progress.value = Math.min(1, Math.max(0, el.currentTime / el.duration));
}

function handleSeek(event: MouseEvent) {
  const el = videoRef.value;
  const bar = event.currentTarget as HTMLElement | null;
  if (!el || !bar || !el.duration || !Number.isFinite(el.duration)) return;
  const rect = bar.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  el.currentTime = ratio * el.duration;
  progress.value = ratio;
}
</script>

<template>
  <div class="group/video relative size-full cursor-pointer select-none" @click="togglePlayback">
    <video
      ref="videoRef"
      :src="toDesktopAssetUrl(videoAsset.assetPath)"
      :poster="posterUrl"
      :muted="muted"
      playsinline
      loop
      preload="metadata"
      class="size-full"
      :class="isLandscape ? 'object-contain' : 'object-cover'"
      @play="playing = true"
      @pause="playing = false"
      @ended="playing = false"
      @timeupdate="handleTimeUpdate"
    />

    <div
      v-if="!playing"
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 grid place-items-center"
    >
      <span
        class="grid size-13 place-items-center rounded-full bg-black/45 text-white ring-1 ring-white/25 backdrop-blur-xs transition-transform duration-150 group-hover/video:scale-105"
      >
        <Play class="ml-0.5 size-6 fill-current" />
      </span>
    </div>

    <button
      type="button"
      class="absolute top-12 right-3 z-20 grid size-7 place-items-center rounded-full bg-black/45 text-white/90 backdrop-blur-xs transition-opacity duration-150 hover:bg-black/65"
      :class="playing ? 'opacity-75 hover:opacity-100' : 'opacity-90'"
      :aria-label="muted ? t('spaces.media.player.unmute') : t('spaces.media.player.mute')"
      @click.stop="toggleMute"
    >
      <VolumeX v-if="muted" class="size-3.5" :stroke-width="1.75" />
      <Volume2 v-else class="size-3.5" :stroke-width="1.75" />
    </button>

    <div class="absolute inset-x-0 bottom-0 z-20 flex h-3 cursor-pointer items-end" @click.stop="handleSeek">
      <div class="h-[2.5px] w-full bg-white/20 transition-all duration-120 group-hover/video:h-1">
        <div
          class="h-full bg-white/90 transition-[width] duration-100"
          :style="{ width: `${progress * 100}%` }"
        />
      </div>
    </div>
  </div>
</template>
