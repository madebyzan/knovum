<script setup lang="ts">
import { Pause, Play, Volume2, VolumeX, X } from "@lucide/vue";
import { computed, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { formatDurationMs } from "../../../../foundation/media/format-duration";
import { versionedMediaSource } from "../../../../foundation/media/media-element-source";
import type { SpaceMediaPlaybackState } from "../../../../foundation/media/playback";
import { useMediaPlayback } from "../../../../foundation/media/use-media-playback";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import SpaceMediaTimeline from "../../../../shared/ui/UiMediaTimeline.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { mediaProviderDisplayName } from "../../model/media/provider-display-name";
import type { SpaceMediaPayload } from "../../model/nodes/capabilities";

const WAVEFORM_BAR_COUNT = 52;

const props = withDefaults(defineProps<{ data: SpaceMediaPayload; interactive?: boolean }>(), {
  interactive: false,
});
const emit = defineEmits<{
  playbackError: [message: string];
  playback: [state: SpaceMediaPlaybackState];
  unload: [];
}>();
const { t } = useI18n();

const mediaElement = useTemplateRef<HTMLMediaElement>("mediaElement");
const source = computed(() => versionedMediaSource(props.data.assetPath, props.data.sourceRevision));
const analysis = computed(() => {
  const current = props.data.mediaAnalysis;
  return current?.sourceRevision === props.data.sourceRevision ? current : undefined;
});
const waveform = computed(() => compactWaveform(analysis.value?.waveform));

const playback = useMediaPlayback(mediaElement, {
  sourceRevision: () => props.data.sourceRevision,
  onPlayback: (state) => emit("playback", state),
  onUnload: () => emit("unload"),
});

const effectiveDurationMs = computed(() => analysis.value?.durationMs || playback.durationMs.value || 0);
const durationLabel = computed(() =>
  effectiveDurationMs.value > 0 ? formatDurationMs(effectiveDurationMs.value) : "—",
);
const playedRatio = computed(() =>
  effectiveDurationMs.value > 0 ? Math.min(playback.currentMs.value / effectiveDurationMs.value, 1) : 0,
);
const seekable = computed(() =>
  Boolean(props.interactive && playback.loaded.value && effectiveDurationMs.value > 0),
);

function requestPlayback() {
  void playback.togglePlayback().catch((error) => emit("playbackError", getErrorMessage(error)));
}

function seekFromSlider(event: Event) {
  playback.seekFromControl(Number((event.target as HTMLInputElement).value));
}

function compactWaveform(samples?: number[]) {
  if (!samples?.length) return [];
  const count = Math.min(samples.length, WAVEFORM_BAR_COUNT);
  const bucketSize = samples.length / count;
  const peaks = Array.from({ length: count }, (_, index) => {
    const start = Math.floor(index * bucketSize);
    const end = Math.max(start + 1, Math.floor((index + 1) * bucketSize));
    return Math.max(...samples.slice(start, end));
  });
  const maximum = Math.max(...peaks);
  return maximum > 0 ? peaks.map((peak) => Math.sqrt(peak / maximum)) : peaks;
}

watch(
  () => props.interactive,
  (interactive) => {
    if (!interactive && (playback.playing.value || playback.loaded.value)) playback.unload();
  },
);

defineExpose({ seekTo: playback.seekTo, togglePlayback: playback.togglePlayback, unload: playback.unload });
</script>

<template>
  <div
    class="pointer-events-none grid min-h-0 flex-1 grid-cols-[2.25rem_minmax(0,1fr)] grid-rows-[1.25rem_2.25rem] content-center gap-x-3 gap-y-1 px-3 py-2 select-none"
  >
    <UiIconButton
      class="nodrag pointer-events-auto row-span-2 size-9 self-center rounded-full border border-stroke-strong bg-surface-raised text-fg-primary shadow-control hover:bg-surface-control-hover"
      :label="playback.playing.value ? t('common.pause') : t('spaces.media.player.play')"
      size="sm"
      tooltip
      @click.stop="requestPlayback"
    >
      <Pause v-if="playback.playing.value" class="size-3.5" fill="currentColor" />
      <Play v-else class="ml-px size-3.5" fill="currentColor" />
    </UiIconButton>

    <div class="flex min-w-0 items-center gap-1.5">
      <strong class="min-w-0 flex-1 truncate text-label font-medium">{{ data.title }}</strong>
      <span
        v-if="data.origin && !playback.loaded.value"
        class="max-w-16 shrink-0 truncate text-caption-sm text-fg-tertiary"
      >
        {{ mediaProviderDisplayName(data.origin.provider) }}
      </span>
      <span class="shrink-0 text-caption-sm text-fg-tertiary tabular-nums">
        <template v-if="playback.loaded.value">{{ formatDurationMs(playback.currentMs.value) }} / </template
        >{{ durationLabel }}
      </span>
      <template v-if="playback.loaded.value">
        <UiTooltip :text="t('spaces.media.player.speed')" side="top">
          <button
            type="button"
            class="nodrag pointer-events-auto shrink-0 rounded px-1 py-0.5 font-mono text-caption-sm font-medium text-fg-secondary tabular-nums transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            :aria-label="t('spaces.media.player.speed')"
            @click.stop="playback.cycleRate"
          >
            {{ playback.rate.value }}×
          </button>
        </UiTooltip>
        <UiIconButton
          class="nodrag pointer-events-auto size-6 shrink-0"
          :label="playback.muted.value ? t('spaces.media.player.unmute') : t('spaces.media.player.mute')"
          size="sm"
          tooltip
          @click.stop="playback.toggleMute"
        >
          <VolumeX v-if="playback.muted.value" class="size-3" />
          <Volume2 v-else class="size-3" />
        </UiIconButton>
        <UiIconButton
          class="nodrag pointer-events-auto -mr-1 size-6 shrink-0"
          :label="t('spaces.media.player.closePlayback')"
          size="sm"
          @click.stop="playback.unload"
        >
          <X class="size-3" />
        </UiIconButton>
      </template>
    </div>

    <div
      class="relative flex min-w-0 items-center rounded-sm focus-within:ring-1 focus-within:ring-stroke-accent"
    >
      <template v-if="analysis && waveform.length">
        <span class="flex h-full w-full items-center justify-between" aria-hidden="true">
          <span
            v-for="(amplitude, index) in waveform"
            :key="index"
            class="w-0.5 flex-none rounded-full"
            :class="(index + 1) / waveform.length <= playedRatio ? 'bg-fg-accent' : 'bg-current/28'"
            :style="{ height: `${Math.round(5 + amplitude * 27)}px` }"
          />
        </span>
        <input
          class="nodrag absolute inset-0 size-full opacity-0"
          :class="seekable ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none cursor-default'"
          type="range"
          min="0"
          :max="effectiveDurationMs"
          :value="playback.currentMs.value"
          :disabled="!seekable"
          :aria-label="t('spaces.media.player.timeline')"
          @input="seekFromSlider"
        />
      </template>
      <SpaceMediaTimeline
        v-else-if="playback.loaded.value && effectiveDurationMs > 0"
        class="nodrag pointer-events-auto w-full"
        tone="control"
        :current-ms="playback.currentMs.value"
        :duration-ms="effectiveDurationMs"
        @seek="playback.seekFromControl"
      />
      <span v-else class="flex h-full items-center text-caption-sm text-fg-tertiary" role="status">
        {{ t("spaces.media.analysis.unavailable") }}
      </span>
    </div>

    <audio v-if="playback.loaded.value" ref="mediaElement" :src="source" preload="metadata" class="hidden" />
  </div>
</template>
