<script setup lang="ts">
import { CircleAlert, X } from "@lucide/vue";
import { clamp } from "es-toolkit";
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import { useTaskStore } from "../../../../../../foundation/tasks/task-store";
import UiActivityMark from "../../../../../../shared/ui/UiActivityMark.vue";
import UiIconButton from "../../../../../../shared/ui/UiIconButton.vue";
import UiShimmerText from "../../../../../../shared/ui/UiShimmerText.vue";
import SpaceCanvasWorkEffect from "./SpaceCanvasWorkEffect.vue";
import { useNodeWorkTask } from "./use-node-work-task";

const RING_CIRCUMFERENCE = 31.42;

const props = withDefaults(
  defineProps<{
    nodeId: string;
    label: string;
    phase: "active" | "failed";
    /** `"loading"` renders a quiet luminous shimmer for asset decoding; `"work"` shows live work status. */
    appearance?: "work" | "loading";
  }>(),
  { appearance: "work" },
);

const { t } = useI18n();
const tasks = useTaskStore();
const work = useNodeWorkTask(toRef(props, "nodeId"));
/** What is happening, said by the work itself when it belongs to this node. */
const message = computed(() => work.value?.statusMessage ?? props.label);
const progress = computed(() =>
  props.phase === "active" && work.value?.progress !== undefined
    ? Math.round(clamp(work.value.progress, 0, 100))
    : undefined,
);
const ringOffset = computed(() =>
  progress.value === undefined ? undefined : RING_CIRCUMFERENCE * (1 - progress.value / 100),
);
</script>

<template>
  <div
    class="@container relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
    :class="appearance === 'loading' ? 'bg-surface-skeleton' : 'work-state-enter bg-surface-muted'"
    role="status"
    aria-live="polite"
    :aria-label="message"
  >
    <SpaceCanvasWorkEffect
      v-if="phase === 'active'"
      :placement="appearance === 'loading' ? 'skeleton' : 'field'"
    />

    <div
      v-if="phase === 'active' && appearance === 'work'"
      class="relative inline-flex max-w-[90%] items-center gap-1.5 rounded-full border border-stroke-strong/70 bg-surface-overlay/88 py-1 pr-2.5 pl-2 text-caption font-medium text-fg-primary shadow-control backdrop-blur-md"
      :class="work?.cancellable && 'pr-1'"
    >
      <svg
        v-if="progress !== undefined"
        class="size-3.5 shrink-0 -rotate-90 text-fg-accent"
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
          :stroke-dasharray="RING_CIRCUMFERENCE"
          :stroke-dashoffset="ringOffset"
          class="transition-[stroke-dashoffset] duration-200 ease-standard motion-reduce:transition-none"
        />
      </svg>
      <UiActivityMark v-else size="sm" class="text-fg-accent" />
      <UiShimmerText class="hidden min-w-0 truncate @[9.5rem]:inline">{{ message }}</UiShimmerText>
      <span
        v-if="progress !== undefined"
        class="hidden shrink-0 font-mono text-caption-sm text-fg-tertiary tabular-nums @[12rem]:inline"
      >
        {{ progress }}%
      </span>
      <UiIconButton
        v-if="work?.cancellable"
        :label="t('common.cancel')"
        size="sm"
        class="size-4.5 shrink-0 rounded-full text-fg-tertiary hover:bg-surface-control-hover hover:text-fg-primary"
        :disabled="work.cancelling"
        @pointerdown.stop
        @click.stop="tasks.cancel(work.id)"
      >
        <X class="size-3" />
      </UiIconButton>
    </div>

    <span
      v-else-if="phase === 'failed'"
      class="relative inline-flex max-w-[90%] items-center gap-1.5 rounded-full border border-stroke-danger/25 bg-surface-overlay/92 px-2.5 py-1 text-caption font-medium text-fg-danger shadow-control backdrop-blur-sm"
    >
      <CircleAlert class="size-3.5 shrink-0" :stroke-width="1.6" />
      <span class="hidden truncate @[8.5rem]:inline">{{ label }}</span>
    </span>

    <div
      v-if="appearance === 'work' && progress !== undefined"
      class="absolute inset-x-0 bottom-0 h-0.5 bg-surface-control/70"
      role="presentation"
    >
      <div
        class="h-full bg-surface-accent transition-[width] duration-200 ease-standard motion-reduce:transition-none"
        :style="{ width: `${progress}%` }"
      />
    </div>
  </div>
</template>

<style scoped>
.work-state-enter {
  animation: work-state-enter 160ms ease-out both;
}

@keyframes work-state-enter {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .work-state-enter {
    animation: none;
  }
}
</style>
