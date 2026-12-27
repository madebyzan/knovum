<script setup lang="ts">
import { clamp } from "es-toolkit";
import { computed, toRef } from "vue";

import { useTaskStore } from "../../../../../../foundation/tasks/task-store";
import CanvasStatusChip from "./CanvasStatusChip.vue";
import SpaceCanvasWorkEffect from "./SpaceCanvasWorkEffect.vue";
import { useNodeWorkTask } from "./use-node-work-task";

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

const tasks = useTaskStore();
const work = useNodeWorkTask(toRef(props, "nodeId"));
/** What is happening, said by the work itself when it belongs to this node. */
const message = computed(() => work.value?.statusMessage ?? props.label);
const progress = computed(() =>
  props.phase === "active" && work.value?.progress !== undefined
    ? Math.round(clamp(work.value.progress, 0, 100))
    : undefined,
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

    <CanvasStatusChip
      v-if="appearance === 'work'"
      class="max-w-[90%]"
      :tone="phase === 'failed' ? 'failed' : 'running'"
      :label="phase === 'failed' ? label : message"
      :progress="progress"
      shimmer
      :cancellable="phase === 'active' && Boolean(work?.cancellable)"
      :cancelling="work?.cancelling ?? false"
      @cancel="work && tasks.cancel(work.id)"
    />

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
