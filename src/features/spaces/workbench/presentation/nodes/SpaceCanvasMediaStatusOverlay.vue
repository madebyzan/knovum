<script setup lang="ts">
import { toRef } from "vue";

import CanvasStatusChip from "../../../canvas/host/presentation/nodes/CanvasStatusChip.vue";
import type { SpaceNodePayload } from "../../../model/nodes/node-payload";
import {
  MEDIA_STATUS_FADE_RANGE_PX,
  MEDIA_STATUS_FADE_START_PX,
  useCanvasMediaStatus,
} from "./use-canvas-media-status";

// oxlint-disable-next-line import/no-unassigned-import
import "./space-canvas-media-status.css";

const props = defineProps<{
  id: string;
  data: SpaceNodePayload;
  nodeWidth: number;
}>();

const {
  activeTask,
  status,
  showEdgeScan,
  progress,
  tooSmall,
  labelExpandedAtRest,
  canCancel,
  canRetry,
  canDismiss,
  cancelTask,
  retryTask,
  dismissTask,
} = useCanvasMediaStatus({
  id: toRef(props, "id"),
  data: toRef(props, "data"),
  nodeWidth: toRef(props, "nodeWidth"),
});
</script>

<template>
  <!-- Layer 1 (Frame Signal): unified 2px bottom progress track (matching SpaceCanvasProcessingState)
       and restrained 1px danger ring on failure — visible at every zoom level with zero overflow. -->
  <Transition name="media-frame-cue">
    <div
      v-if="showEdgeScan"
      data-frame-signal="media-running"
      class="pointer-events-none absolute inset-0 overflow-hidden rounded-lg"
      aria-hidden="true"
    >
      <div class="absolute inset-x-0 bottom-0 h-0.5 bg-surface-control/70">
        <div
          v-if="progress !== undefined"
          class="h-full bg-surface-accent transition-[width] duration-200 ease-standard motion-reduce:transition-none"
          :style="{ width: `${progress}%` }"
        />
        <span v-else class="media-progress-indeterminate" />
      </div>
    </div>
    <div
      v-else-if="status?.tone === 'failed'"
      data-frame-signal="media-failed"
      class="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-stroke-danger/55 ring-inset"
      aria-hidden="true"
    />
  </Transition>

  <!-- Layer 2 (Unified CanvasStatusChip): docked cleanly at bottom-center inside the card ONLY
       during transient active/failed states, using the exact same frosted pill and UiActivityMark
       as SpaceCanvasProcessingState, then dissolving completely to 100% pure artwork at rest. -->
  <div
    class="media-status-anchor pointer-events-none"
    :style="{
      '--node-width': nodeWidth,
      '--media-status-fade-start': MEDIA_STATUS_FADE_START_PX,
      '--media-status-fade-range': MEDIA_STATUS_FADE_RANGE_PX,
    }"
    data-thumbnail-exclude
  >
    <Transition name="media-status">
      <CanvasStatusChip
        v-if="status"
        :tone="status.tone"
        :label="status.label"
        :aria-label="status.ariaLabel"
        :progress="progress"
        shimmer
        :compact-label="!labelExpandedAtRest"
        :cancellable="canCancel"
        :cancelling="activeTask?.cancelling ?? false"
        :retryable="canRetry"
        :dismissible="canDismiss"
        reveal-actions-on-hover
        :interactive="!tooSmall"
        @cancel="cancelTask"
        @retry="retryTask"
        @dismiss="dismissTask"
      />
    </Transition>
  </div>
</template>
