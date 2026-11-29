<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { VideoClip } from "../project";
import { stepTrimFrame } from "../timeline/frame-step";
import { timeToPx } from "../timeline/scale";
import SpaceVideoFilmstrip from "./SpaceVideoFilmstrip.vue";
import { useClipDrag } from "./use-clip-drag";
import type { VideoEditor } from "./use-video-editor";

const props = defineProps<{ clip: VideoClip; editor: VideoEditor }>();
const { t } = useI18n();
const { timeline, gestures } = props.editor;
const EDGES = ["start", "end"] as const;

const drag = useClipDrag(() => props.clip, props.editor, {
  moveKind: "clip-move",
  trimKind: "clip-trim",
  stepTrim: stepTrimFrame,
  minWidthPx: 8,
});
</script>

<template>
  <div
    class="group absolute inset-y-1 overflow-hidden rounded-md border bg-surface-raised shadow-xs select-none"
    :class="
      drag.selected.value
        ? 'border-stroke-accent ring-2 ring-stroke-accent'
        : 'border-stroke-contrast-subtle/30 hover:border-stroke-accent/60'
    "
    :style="drag.geometry.value"
    :data-clip-id="clip.id"
  >
    <SpaceVideoFilmstrip :clip="clip" :editor="editor" />
    <button
      type="button"
      class="absolute inset-0 flex w-full cursor-grab touch-none items-start text-left focus-visible:outline-2 focus-visible:outline-stroke-focus active:cursor-grabbing"
      :aria-label="`${drag.title.value} · ${t('spaces.media.videoEditor.clip.selected')}`"
      @pointerdown="drag.beginMove"
      @pointermove="gestures.move"
      @pointerup="gestures.finish"
      @pointercancel="gestures.cancel"
    >
      <span
        class="sticky left-1.5 mt-1 ml-1 max-w-full truncate rounded bg-surface-scrim/80 px-1.5 py-0.5 text-caption-sm font-medium text-fg-on-image backdrop-blur-xs"
        >{{ drag.title.value }}</span
      >
    </button>
    <button
      v-for="edge in EDGES"
      :key="edge"
      type="button"
      class="absolute inset-y-0 z-10 w-2 cursor-ew-resize touch-none bg-surface-accent/70 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-surface-accent focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :class="[
        edge === 'start' ? 'left-0 rounded-l' : 'right-0 rounded-r',
        { 'opacity-100': drag.selected.value },
      ]"
      :aria-label="
        t(edge === 'start' ? 'spaces.media.videoEditor.trim.start' : 'spaces.media.videoEditor.trim.end')
      "
      @pointerdown="drag.beginTrim($event, edge)"
      @pointermove="gestures.move"
      @pointerup="gestures.finish"
      @pointercancel="gestures.cancel"
      @keydown.left.prevent="drag.nudge(edge, -1)"
      @keydown.right.prevent="drag.nudge(edge, 1)"
    />
    <span
      v-if="clip.fadeInMs"
      class="pointer-events-none absolute top-0 left-0 h-full bg-gradient-to-r from-black/55 to-transparent"
      :style="{ width: `${timeToPx(clip.fadeInMs, timeline.pxPerSecond.value)}px` }"
    />
    <span
      v-if="clip.fadeOutMs"
      class="pointer-events-none absolute top-0 right-0 h-full bg-gradient-to-l from-black/55 to-transparent"
      :style="{ width: `${timeToPx(clip.fadeOutMs, timeline.pxPerSecond.value)}px` }"
    />
  </div>
</template>
