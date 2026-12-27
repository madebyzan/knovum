<script setup lang="ts">
import { Check, CircleAlert, Clock3, PencilLine, RotateCw, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiActivityMark from "../../../../../../shared/ui/UiActivityMark.vue";
import UiShimmerText from "../../../../../../shared/ui/UiShimmerText.vue";

export type CanvasStatusChipTone = "running" | "pending" | "failed" | "done" | "editor";

const RING_CIRCUMFERENCE = 25.13;

const props = withDefaults(
  defineProps<{
    tone: CanvasStatusChipTone;
    label: string;
    ariaLabel?: string;
    progress?: number | undefined;
    shimmer?: boolean;
    compactLabel?: boolean;
    cancellable?: boolean;
    cancelling?: boolean;
    retryable?: boolean;
    dismissible?: boolean;
    /** When true, action controls stay collapsed until hover/focus (except retry on failed). */
    revealActionsOnHover?: boolean;
    interactive?: boolean;
  }>(),
  {
    shimmer: false,
    compactLabel: false,
    cancellable: false,
    cancelling: false,
    retryable: false,
    dismissible: false,
    revealActionsOnHover: false,
    interactive: true,
  },
);

const emit = defineEmits<{
  cancel: [];
  retry: [];
  dismiss: [];
}>();

const { t } = useI18n();

const ringOffset = computed(() =>
  props.progress === undefined ? undefined : RING_CIRCUMFERENCE * (1 - props.progress / 100),
);
const hasActions = computed(() => props.cancellable || props.retryable || props.dismissible);
const actionsExpandedAtRest = computed(() => !props.revealActionsOnHover || props.retryable);
</script>

<template>
  <div
    class="canvas-status-chip nodrag group/chip relative inline-flex h-6 max-w-full items-center rounded-full bg-surface-overlay/92 px-2 text-caption-sm leading-none font-medium shadow-panel ring-1 backdrop-blur-md select-none ring-inset"
    :class="[
      interactive && revealActionsOnHover ? 'pointer-events-auto' : 'pointer-events-none',
      tone === 'failed' ? 'ring-stroke-danger/40' : 'ring-stroke-default',
      `canvas-status-chip--${tone}`,
    ]"
    role="status"
    :title="ariaLabel ?? label"
    :aria-label="ariaLabel ?? label"
  >
    <span class="relative inline-flex size-3 shrink-0 items-center justify-center">
      <svg
        v-if="tone === 'running' && progress !== undefined"
        class="size-3 -rotate-90 text-fg-accent"
        viewBox="0 0 12 12"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="6" cy="6" r="4" stroke="currentColor" stroke-width="1.5" class="opacity-20" />
        <circle
          cx="6"
          cy="6"
          r="4"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          :stroke-dasharray="RING_CIRCUMFERENCE"
          :stroke-dashoffset="ringOffset"
          class="transition-[stroke-dashoffset] duration-200 ease-standard motion-reduce:transition-none"
        />
      </svg>
      <UiActivityMark v-else-if="tone === 'running'" size="sm" class="text-fg-accent" />
      <Check v-else-if="tone === 'done'" class="size-3 text-fg-success" :stroke-width="2" />
      <CircleAlert v-else-if="tone === 'failed'" class="size-3 text-fg-danger" :stroke-width="1.75" />
      <Clock3 v-else-if="tone === 'pending'" class="size-3 text-fg-tertiary" :stroke-width="1.65" />
      <PencilLine v-else class="size-3 text-fg-tertiary" :stroke-width="1.65" />
    </span>

    <span class="canvas-status-drawer" :class="!compactLabel && 'canvas-status-drawer--open'">
      <span class="canvas-status-drawer-inner flex items-center whitespace-nowrap">
        <span class="inline-flex items-center gap-1 pl-1.5">
          <UiShimmerText
            v-if="shimmer && tone === 'running'"
            class="canvas-status-label truncate text-fg-primary"
          >
            {{ label }}
          </UiShimmerText>
          <span
            v-else
            class="canvas-status-label truncate"
            :class="
              tone === 'failed'
                ? 'text-fg-danger'
                : tone === 'running' || tone === 'done'
                  ? 'text-fg-primary'
                  : 'text-fg-secondary'
            "
          >
            {{ label }}
          </span>
          <span
            v-if="progress !== undefined && tone === 'running'"
            class="shrink-0 font-mono text-caption-sm text-fg-tertiary tabular-nums"
          >
            {{ progress }}%
          </span>
        </span>
      </span>
    </span>

    <span
      v-if="hasActions"
      class="canvas-status-drawer"
      :class="actionsExpandedAtRest && 'canvas-status-drawer--open'"
    >
      <span class="canvas-status-drawer-inner flex items-center">
        <span class="flex items-center gap-0.5 pl-1.5">
          <span class="mr-0.5 h-2.5 w-px bg-stroke-default" aria-hidden="true" />
          <button
            v-if="cancellable"
            type="button"
            class="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary disabled:pointer-events-none disabled:opacity-40"
            :class="interactive && 'pointer-events-auto'"
            :title="t('common.cancel')"
            :aria-label="t('common.cancel')"
            :disabled="cancelling"
            @pointerdown.stop
            @click.stop="emit('cancel')"
          >
            <X class="size-2.75" :stroke-width="1.85" />
          </button>
          <button
            v-if="retryable"
            type="button"
            class="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-fg-danger transition-colors duration-120 hover:bg-surface-danger-subtle"
            :class="interactive && 'pointer-events-auto'"
            :title="t('common.retry')"
            :aria-label="t('common.retry')"
            @pointerdown.stop
            @click.stop="emit('retry')"
          >
            <RotateCw class="size-2.5" :stroke-width="2" />
          </button>
          <button
            v-if="dismissible"
            type="button"
            class="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
            :class="interactive && 'pointer-events-auto'"
            :title="t('common.close')"
            :aria-label="t('common.close')"
            @pointerdown.stop
            @click.stop="emit('dismiss')"
          >
            <X class="size-2.75" :stroke-width="1.85" />
          </button>
        </span>
      </span>
    </span>
  </div>
</template>

<style scoped>
.canvas-status-drawer {
  display: grid;
  grid-template-columns: 0fr;
  opacity: 0;
  transition:
    grid-template-columns 200ms var(--ease-standard),
    opacity 150ms var(--ease-standard);
}

.canvas-status-drawer--open,
.canvas-status-chip:hover .canvas-status-drawer,
.canvas-status-chip:focus-within .canvas-status-drawer {
  grid-template-columns: 1fr;
  opacity: 1;
}

.canvas-status-drawer-inner {
  overflow: hidden;
  min-width: 0;
}

.canvas-status-label {
  max-width: 11rem;
}
</style>
