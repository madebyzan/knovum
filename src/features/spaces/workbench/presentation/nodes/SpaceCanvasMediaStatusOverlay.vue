<script setup lang="ts">
import { Check, ChevronRight, PencilLine, RotateCw, X } from "@lucide/vue";
import { toRef } from "vue";
import { useI18n } from "vue-i18n";

import UiShimmerText from "../../../../../shared/ui/UiShimmerText.vue";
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
  selected?: boolean;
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
  canResolve,
  canRetry,
  canDismiss,
  hasActions,
  cancelTask,
  retryTask,
  dismissTask,
  resolveTask,
} = useCanvasMediaStatus({
  id: toRef(props, "id"),
  data: toRef(props, "data"),
  nodeWidth: toRef(props, "nodeWidth"),
  selected: toRef(props, "selected"),
});
</script>

<template>
  <Transition name="media-edge-scan">
    <div
      v-if="showEdgeScan"
      class="pointer-events-none absolute inset-0 overflow-hidden rounded-lg"
      aria-hidden="true"
    >
      <span class="media-edge-scan-bar">
        <span class="media-edge-scan-beam" />
      </span>
    </div>
  </Transition>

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
        class="media-status-strip nodrag group/status relative inline-flex h-5 items-center rounded-full px-1.5 text-caption-sm leading-none font-medium select-none"
        :class="[
          tooSmall ? 'pointer-events-none' : 'pointer-events-auto',
          canResolve && 'cursor-pointer',
          `media-status-strip--${status.tone}`,
        ]"
        :role="canResolve ? 'button' : 'status'"
        :tabindex="canResolve ? 0 : undefined"
        :title="status.ariaLabel"
        :aria-label="status.ariaLabel"
        @pointerdown="canResolve && $event.stopPropagation()"
        @click="canResolve && ($event.stopPropagation(), resolveTask())"
        @keydown.enter.prevent="resolveTask"
        @keydown.space.prevent="resolveTask"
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
              <circle cx="7" cy="7" r="5" stroke="currentColor" stroke-width="1.8" class="opacity-20" />
              <circle
                cx="7"
                cy="7"
                r="5"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                :stroke-dasharray="MEDIA_STATUS_RING_CIRCUMFERENCE"
                :stroke-dashoffset="ringOffset"
                class="transition-[stroke-dashoffset] duration-200 ease-standard motion-reduce:transition-none"
              />
            </svg>
            <span
              v-else-if="status.tone === 'running'"
              key="running"
              class="media-status-dot relative inline-flex size-1.5 rounded-full bg-surface-accent"
            >
              <span class="media-status-dot-pulse" aria-hidden="true" />
            </span>
            <Check
              v-else-if="status.tone === 'done'"
              key="done"
              class="size-3 text-fg-success"
              :stroke-width="2.2"
            />
            <span
              v-else-if="status.tone === 'failed'"
              key="failed"
              class="media-status-dot inline-flex size-1.5 rounded-full bg-surface-danger"
            />
            <span
              v-else-if="status.tone === 'warning'"
              key="warning"
              class="media-status-dot inline-flex size-1.5 rounded-full bg-fg-warning"
            />
            <span
              v-else-if="status.tone === 'pending'"
              key="pending"
              class="media-status-dot inline-flex size-1.5 rounded-full bg-fg-tertiary/60"
            />
            <PencilLine
              v-else
              key="editor"
              class="size-3 text-fg-tertiary transition-colors duration-150 group-hover/status:text-fg-accent"
              :stroke-width="1.75"
            />
          </Transition>
        </span>

        <span class="media-status-drawer" :class="labelExpandedAtRest && 'media-status-drawer--open'">
          <span class="media-status-drawer-inner flex items-center whitespace-nowrap">
            <span class="inline-flex items-center gap-1 pr-0.5 pl-1.5">
              <UiShimmerText v-if="status.shimmer" class="media-status-label truncate font-medium">
                {{ status.label }}
              </UiShimmerText>
              <span
                v-else
                class="media-status-label truncate"
                :class="
                  status.tone === 'failed'
                    ? 'text-fg-danger'
                    : status.tone === 'warning'
                      ? 'text-fg-warning'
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

        <span v-if="hasActions" class="media-status-drawer">
          <span class="media-status-drawer-inner flex items-center">
            <span class="flex items-center gap-0.5 pl-1">
              <span class="mr-0.5 h-2.5 w-px bg-stroke-strong" aria-hidden="true" />
              <button
                v-if="canCancel"
                type="button"
                class="inline-flex size-4 items-center justify-center rounded-full text-fg-tertiary transition-all duration-120 hover:bg-surface-control-hover hover:text-fg-primary active:scale-90 disabled:opacity-40"
                :title="t('common.cancel')"
                :aria-label="t('common.cancel')"
                :disabled="activeTask?.cancelling ?? false"
                @pointerdown.stop
                @click.stop="cancelTask"
              >
                <X class="size-2.75" :stroke-width="1.9" />
              </button>
              <button
                v-if="canRetry"
                type="button"
                class="inline-flex size-4 items-center justify-center rounded-full text-fg-secondary transition-all duration-120 hover:bg-surface-control-hover hover:text-fg-primary active:scale-90"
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
                class="inline-flex size-4 items-center justify-center rounded-full text-fg-tertiary transition-all duration-120 hover:bg-surface-control-hover hover:text-fg-primary active:scale-90"
                :title="t('common.close')"
                :aria-label="t('common.close')"
                @pointerdown.stop
                @click.stop="dismissTask"
              >
                <X class="size-2.75" :stroke-width="1.9" />
              </button>
              <ChevronRight
                v-if="canResolve"
                class="size-3 text-fg-warning transition-transform duration-150 group-hover/status:translate-x-0.5"
                :stroke-width="2"
                aria-hidden="true"
              />
            </span>
          </span>
        </span>
      </div>
    </Transition>
  </div>
</template>
