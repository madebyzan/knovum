<script setup lang="ts">
import { CircleAlert, Check, Clock3, PencilLine, RotateCw, X } from "@lucide/vue";
import { toRef } from "vue";
import { useI18n } from "vue-i18n";

import type { SpaceNodePayload } from "../../../model/nodes/node-payload";
import {
  MEDIA_STATUS_FADE_RANGE_PX,
  MEDIA_STATUS_FADE_START_PX,
  MEDIA_STATUS_RING_CIRCUMFERENCE,
  useCanvasMediaStatus,
} from "./use-canvas-media-status";

// oxlint-disable-next-line import/no-unassigned-import
import "./space-canvas-media-status.css";

const props = defineProps<{
  id: string;
  data: SpaceNodePayload;
  nodeWidth: number;
}>();

const { t } = useI18n();
const {
  activeTask,
  status,
  showEdgeScan,
  progress,
  ringOffset,
  tooSmall,
  labelExpandedAtRest,
  canCancel,
  canRetry,
  canDismiss,
  hasActions,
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
  <!-- Layer 1 (Frame Signal): restrained 1px perimeter cue stays visible at every zoom level with
       zero artwork occlusion and zero neon laser clichés. -->
  <Transition name="media-frame-cue">
    <div
      v-if="showEdgeScan"
      data-frame-signal="media-running"
      class="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-stroke-accent/30 ring-inset"
      aria-hidden="true"
    />
    <div
      v-else-if="status?.tone === 'failed'"
      data-frame-signal="media-failed"
      class="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-stroke-danger/55 ring-inset"
      aria-hidden="true"
    />
  </Transition>

  <!-- Layer 2 (Bottom-Left Instrument Pill): tactile surface-panel micro-pill sharing the exact
       6px top gap and 20px height of CanvasNodeBadges (bottom-right) for quiet editorial symmetry. -->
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
      <div
        v-if="status"
        class="media-status-strip nodrag group/status relative inline-flex h-5 items-center rounded-full px-2 text-caption-sm leading-none font-medium select-none"
        :class="[
          tooSmall ? 'pointer-events-none' : 'pointer-events-auto',
          `media-status-strip--${status.tone}`,
        ]"
        role="status"
        :title="status.ariaLabel"
        :aria-label="status.ariaLabel"
      >
        <span class="relative inline-flex size-3 shrink-0 items-center justify-center">
          <Transition name="media-status-icon" mode="out-in">
            <svg
              v-if="status.tone === 'running' && progress !== undefined"
              key="progress"
              class="size-3 -rotate-90 text-fg-accent"
              viewBox="0 0 14 14"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="7" cy="7" r="5" stroke="currentColor" stroke-width="1.6" class="opacity-20" />
              <circle
                cx="7"
                cy="7"
                r="5"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                :stroke-dasharray="MEDIA_STATUS_RING_CIRCUMFERENCE"
                :stroke-dashoffset="ringOffset"
                class="transition-[stroke-dashoffset] duration-200 ease-standard motion-reduce:transition-none"
              />
            </svg>
            <svg
              v-else-if="status.tone === 'running'"
              key="running"
              class="media-status-spinner size-3 text-fg-secondary"
              viewBox="0 0 14 14"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="7" cy="7" r="5" stroke="currentColor" stroke-width="1.5" class="opacity-20" />
              <path d="M7 2a5 5 0 0 1 5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            </svg>
            <Check
              v-else-if="status.tone === 'done'"
              key="done"
              class="size-3 text-fg-success"
              :stroke-width="2"
            />
            <CircleAlert
              v-else-if="status.tone === 'failed'"
              key="failed"
              class="size-3 text-fg-danger"
              :stroke-width="1.85"
            />
            <Clock3
              v-else-if="status.tone === 'pending'"
              key="pending"
              class="size-3 text-fg-tertiary"
              :stroke-width="1.75"
            />
            <PencilLine
              v-else
              key="editor"
              class="size-3 text-fg-tertiary transition-colors duration-150 group-hover/status:text-fg-primary"
              :stroke-width="1.75"
            />
          </Transition>
        </span>

        <span class="media-status-drawer" :class="labelExpandedAtRest && 'media-status-drawer--open'">
          <span class="media-status-drawer-inner flex items-center whitespace-nowrap">
            <span class="inline-flex items-center gap-1 pl-1.5">
              <span
                class="media-status-label truncate"
                :class="
                  status.tone === 'failed'
                    ? 'text-fg-danger'
                    : status.tone === 'running'
                      ? 'text-fg-secondary'
                      : 'text-fg-tertiary'
                "
              >
                {{ status.label }}
              </span>
              <span
                v-if="progress !== undefined"
                class="font-mono text-caption-sm text-fg-tertiary tabular-nums"
              >
                {{ progress }}%
              </span>
            </span>
          </span>
        </span>

        <span v-if="hasActions" class="media-status-drawer" :class="canRetry && 'media-status-drawer--open'">
          <span class="media-status-drawer-inner flex items-center">
            <span class="flex items-center gap-0.5 pl-1.5">
              <span class="mr-0.5 h-2.5 w-px bg-stroke-default" aria-hidden="true" />
              <button
                v-if="canCancel"
                type="button"
                class="inline-flex size-4 items-center justify-center rounded-full text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
                :title="t('common.cancel')"
                :aria-label="t('common.cancel')"
                :disabled="activeTask?.cancelling ?? false"
                @pointerdown.stop
                @click.stop="cancelTask"
              >
                <X class="size-2.75" :stroke-width="1.8" />
              </button>
              <button
                v-if="canRetry"
                type="button"
                class="inline-flex size-4 items-center justify-center rounded-full text-fg-danger transition-colors duration-120 hover:bg-surface-danger-subtle"
                :title="t('common.retry')"
                :aria-label="t('common.retry')"
                @pointerdown.stop
                @click.stop="retryTask"
              >
                <RotateCw class="size-2.5" :stroke-width="2" />
              </button>
              <button
                v-if="canDismiss"
                type="button"
                class="inline-flex size-4 items-center justify-center rounded-full text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
                :title="t('common.close')"
                :aria-label="t('common.close')"
                @pointerdown.stop
                @click.stop="dismissTask"
              >
                <X class="size-2.75" :stroke-width="1.8" />
              </button>
            </span>
          </span>
        </span>
      </div>
    </Transition>
  </div>
</template>
