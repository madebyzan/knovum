<script setup lang="ts">
import { clamp } from "es-toolkit";
import { ProgressIndicator, ProgressRoot } from "reka-ui";
import { computed, type HTMLAttributes } from "vue";

import { cn } from "./cn";

const props = withDefaults(
  defineProps<{
    /** Work done out of `max`; `null` when the amount of work is not known yet. */
    value?: number | null | undefined;
    max?: number | undefined;
    label?: string | undefined;
    class?: HTMLAttributes["class"];
  }>(),
  {
    value: 0,
    max: 100,
    label: undefined,
  },
);

const clamped = computed(() => (props.value === null ? null : clamp(props.value, 0, props.max)));
const ratio = computed(() => (clamped.value === null ? null : clamped.value / props.max));
const fill = computed(() => (ratio.value === null ? undefined : `${ratio.value * 100}%`));
const activeDeterminate = computed(() => ratio.value !== null && ratio.value > 0 && ratio.value < 1);
</script>

<template>
  <ProgressRoot
    :model-value="clamped"
    :max="max"
    :aria-label="label"
    :class="cn('relative h-1.5 w-full overflow-hidden rounded-full bg-surface-control', props.class)"
  >
    <ProgressIndicator
      :class="
        cn(
          'relative h-full overflow-hidden rounded-full',
          clamped === null
            ? 'ui-progress-beam w-1/2'
            : 'bg-surface-accent transition-[width] duration-200 ease-standard',
          activeDeterminate && 'ui-progress-active',
        )
      "
      :style="fill === undefined ? undefined : { width: fill }"
    />
  </ProgressRoot>
</template>

<style scoped>
/* Unknown progress glides as a soft tapered light beam instead of a hard-edged bar. */
.ui-progress-beam {
  background-image: linear-gradient(
    90deg,
    transparent 0%,
    var(--color-surface-accent) 42%,
    var(--color-surface-accent) 58%,
    transparent 100%
  );
  animation: ui-progress-sweep 1.5s cubic-bezier(0.4, 0, 0.2, 1) infinite;
  will-change: transform;
}

/* Active determinate transfers carry a quiet specular glint so live work never feels stalled. */
.ui-progress-active::after {
  content: "";
  position: absolute;
  inset: 0;
  background-image: linear-gradient(90deg, transparent 0%, oklch(1 0 0 / 0.36) 50%, transparent 100%);
  animation: ui-progress-glint 1.8s cubic-bezier(0.4, 0, 0.2, 1) infinite;
  will-change: transform;
}

@keyframes ui-progress-sweep {
  from {
    transform: translateX(-110%);
  }
  to {
    transform: translateX(210%);
  }
}

@keyframes ui-progress-glint {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-progress-beam,
  .ui-progress-active::after {
    animation: none;
  }
}
</style>
