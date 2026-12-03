<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { VideoAudioClip } from "../project";
import { stepAudioTrimFrame } from "../timeline/frame-step";
import SpaceVideoWaveform from "./SpaceVideoWaveform.vue";
import { useClipDrag } from "./use-clip-drag";
import type { VideoEditor } from "./use-video-editor";

const props = defineProps<{ clip: VideoAudioClip; editor: VideoEditor }>();
const { t } = useI18n();
const { gestures } = props.editor;
const EDGES = ["start", "end"] as const;

const drag = useClipDrag(() => props.clip, props.editor, {
  moveKind: "audio-move",
  trimKind: "audio-trim",
  stepTrim: stepAudioTrimFrame,
  minWidthPx: 10,
});
</script>

<template>
  <div
    class="absolute inset-y-0.5 overflow-hidden rounded border bg-surface-success-subtle"
    :class="drag.selected.value ? 'border-stroke-accent ring-1 ring-stroke-accent' : 'border-stroke-default'"
    :style="drag.geometry.value"
  >
    <SpaceVideoWaveform :clip="clip" :editor="editor" />
    <button
      type="button"
      class="absolute inset-0 flex w-full cursor-grab touch-none items-center text-left text-caption-sm font-medium text-fg-secondary focus-visible:outline-2 focus-visible:outline-stroke-focus active:cursor-grabbing"
      :aria-label="drag.title.value"
      @pointerdown="drag.beginMove"
      @pointermove="gestures.move"
      @pointerup="gestures.finish"
      @pointercancel="gestures.cancel"
    >
      <span class="sticky left-1.5 max-w-full truncate px-1.5">{{ drag.title.value }}</span>
    </button>
    <button
      v-for="edge in EDGES"
      :key="edge"
      type="button"
      class="absolute inset-y-0 w-1.5 cursor-ew-resize touch-none bg-surface-accent/40 hover:bg-surface-accent focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :class="edge === 'start' ? 'left-0' : 'right-0'"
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
  </div>
</template>
