<script setup lang="ts">
import { Camera, Check, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "@lucide/vue";
import { computed, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import { versionedMediaSource } from "../../../../foundation/media/media-element-source";
import type { SpaceMediaPlaybackState } from "../../../../foundation/media/playback";
import { useMediaPlayback } from "../../../../foundation/media/use-media-playback";
import { toast } from "../../../../shared/ui/toast";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import SpaceMediaTimeline from "../../../../shared/ui/UiMediaTimeline.vue";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
import type { SpaceAudioPayload, SpaceVideoPayload } from "../../model/nodes/node-payload";
import type { VideoFrameCaptureState } from "../video-frame-capture";

const props = withDefaults(
  defineProps<{
    media: SpaceVideoPayload | SpaceAudioPayload;
    visible?: boolean;
    frameCaptureState?: VideoFrameCaptureState;
  }>(),
  { visible: true, frameCaptureState: "idle" },
);

const emit = defineEmits<{
  timeUpdate: [ms: number];
  playback: [state: SpaceMediaPlaybackState];
  captureFrame: [timestampMs: number];
}>();
const { t } = useI18n();
const mediaElement = useTemplateRef<HTMLMediaElement>("mediaElement");

const isVideo = computed(() => props.media.kind === "video");
const mediaSrc = computed(() => versionedMediaSource(props.media.assetPath, props.media.sourceRevision));
const posterSrc = computed(() =>
  props.media.kind === "video"
    ? versionedMediaSource(props.media.previewPath, props.media.sourceRevision)
    : undefined,
);
const fallbackDurationMs = computed(() => {
  if (props.media.mediaAnalysis?.durationMs) return props.media.mediaAnalysis.durationMs;
  if (props.media.kind === "video" && props.media.durationSeconds) return props.media.durationSeconds * 1_000;
  return 0;
});

const {
  loaded,
  playing,
  currentMs,
  durationMs,
  rate,
  muted,
  togglePlayback: rawToggle,
  pause,
  seekTo: rawSeekTo,
  seekFromControl,
  skipBy,
  cycleRate,
  toggleMute,
} = useMediaPlayback(mediaElement, {
  sourceRevision: () => props.media.sourceRevision,
  onPlayback: (state) => {
    emit("timeUpdate", state.currentMs);
    emit("playback", state);
  },
  onUnload: () => {
    loaded.value = true;
  },
});

loaded.value = true;
const effectiveDurationMs = computed(() => durationMs.value || fallbackDurationMs.value);

watch(
  () => props.visible,
  (visible) => {
    if (!visible && playing.value) pause();
  },
);

async function seekTo(startMs: number, options?: { autoplay?: boolean }) {
  try {
    await rawSeekTo(startMs, options);
  } catch {
    toast.error(t("spaces.media.player.playbackFailed"));
  }
}

async function togglePlayback() {
  try {
    await rawToggle();
  } catch {
    toast.error(t("spaces.media.player.playbackFailed"));
  }
}

defineExpose({ seekTo, togglePlayback, skipBy, pause });
</script>

<template>
  <div
    data-reader-ignore-selection
    class="shrink-0 border-b border-stroke-divider/70 bg-surface-panel p-3 select-none"
    :class="
      isVideo &&
      '@4xl:flex @4xl:min-w-0 @4xl:flex-1 @4xl:flex-col @4xl:justify-center @4xl:border-r @4xl:border-b-0 @4xl:bg-surface-canvas @4xl:p-6'
    "
  >
    <div
      class="mx-auto flex w-full flex-col gap-2"
      :class="isVideo ? 'max-w-4xl @4xl:gap-3' : '@3xl:max-w-3xl'"
    >
      <div
        v-if="isVideo"
        class="relative overflow-hidden rounded-lg bg-surface-stage @4xl:rounded-xl @4xl:shadow-sm"
      >
        <video
          ref="mediaElement"
          :src="mediaSrc"
          :poster="posterSrc"
          preload="metadata"
          class="block aspect-video max-h-56 w-full cursor-pointer object-contain @4xl:max-h-[min(66vh,34rem)]"
          @click="togglePlayback"
        />
        <Transition
          enter-active-class="animate-in fade-in-0 duration-150 ease-standard motion-reduce:animate-none"
          leave-active-class="animate-out fade-out-0 duration-220 ease-standard motion-reduce:animate-none"
        >
          <div
            v-if="frameCaptureState !== 'idle'"
            data-testid="video-capture-overlay"
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 rounded-[inherit] transition-colors duration-150"
            :class="
              frameCaptureState === 'capturing'
                ? 'bg-surface-stage/15 ring-2 ring-stroke-accent/45 ring-inset'
                : 'border border-stroke-accent/50 bg-surface-accent-subtle'
            "
          />
        </Transition>
      </div>
      <audio v-else ref="mediaElement" :src="mediaSrc" preload="metadata" class="hidden" />

      <div
        class="flex w-full items-center gap-1.5 rounded-lg border border-stroke-divider bg-surface-raised px-2 py-1.5"
      >
        <UiIconButton
          size="sm"
          tooltip
          :label="playing ? t('common.pause') : t('spaces.media.player.play')"
          @click="togglePlayback"
        >
          <Pause v-if="playing" class="size-3.5" fill="currentColor" />
          <Play v-else class="ml-px size-3.5" fill="currentColor" />
        </UiIconButton>
        <UiIconButton size="sm" tooltip :label="t('spaces.media.player.skipBack')" @click="skipBy(-10_000)">
          <RotateCcw class="size-3" />
        </UiIconButton>
        <UiIconButton size="sm" tooltip :label="t('spaces.media.player.skipForward')" @click="skipBy(10_000)">
          <RotateCw class="size-3" />
        </UiIconButton>
        <SpaceMediaTimeline
          tone="control"
          class="mx-1"
          :current-ms="currentMs"
          :duration-ms="effectiveDurationMs"
          @seek="seekFromControl"
        />
        <span class="shrink-0 font-mono text-caption-sm text-fg-tertiary tabular-nums">
          {{ formatDurationMs(currentMs) }} / {{ formatDurationMs(effectiveDurationMs) }}
        </span>
        <button
          type="button"
          class="shrink-0 rounded px-1.5 py-0.5 font-mono text-caption-sm font-medium text-fg-secondary tabular-nums transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
          :aria-label="t('spaces.media.player.speed')"
          :title="t('spaces.media.player.speed')"
          @click="cycleRate"
        >
          {{ rate }}×
        </button>
        <UiIconButton
          v-if="isVideo"
          size="sm"
          tooltip
          data-testid="video-capture-frame"
          :aria-busy="frameCaptureState === 'capturing' || undefined"
          :disabled="frameCaptureState === 'capturing'"
          :class="frameCaptureState === 'capturing' && 'disabled:opacity-75'"
          :label="t('spaces.media.player.captureFrame')"
          @click="emit('captureFrame', currentMs)"
        >
          <UiSpinner
            v-if="frameCaptureState === 'capturing'"
            size="sm"
            tone="current"
            :label="t('spaces.media.player.captureFrame')"
          />
          <Check
            v-else-if="frameCaptureState === 'captured'"
            class="size-3.5 text-fg-accent"
            :stroke-width="1.75"
          />
          <Camera v-else class="size-3.5" />
        </UiIconButton>
        <UiIconButton
          size="sm"
          tooltip
          :label="muted ? t('spaces.media.player.unmute') : t('spaces.media.player.mute')"
          @click="toggleMute"
        >
          <VolumeX v-if="muted" class="size-3.5" />
          <Volume2 v-else class="size-3.5" />
        </UiIconButton>
      </div>
    </div>
  </div>
</template>
