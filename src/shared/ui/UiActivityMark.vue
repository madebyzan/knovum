<script setup lang="ts">
import type { HTMLAttributes } from "vue";

import { cn } from "./cn";
import UiKnovumAiIcon from "./UiKnovumAiIcon.vue";

const props = withDefaults(
  defineProps<{
    variant?: "bars" | "spark";
    size?: "sm" | "md";
    barClass?: string | undefined;
    class?: HTMLAttributes["class"];
  }>(),
  {
    variant: "bars",
    size: "sm",
    barClass: undefined,
  },
);
</script>

<template>
  <span
    v-if="variant === 'spark'"
    :class="
      cn(
        'ui-activity-spark inline-flex shrink-0 items-center justify-center text-current',
        size === 'md' ? 'size-4' : 'size-3.5',
        props.class,
      )
    "
    aria-hidden="true"
  >
    <UiKnovumAiIcon class="size-full" />
  </span>
  <span
    v-else
    :class="
      cn(
        'inline-flex shrink-0 items-center justify-center gap-0.5 text-current',
        size === 'md' ? 'size-4' : 'size-3.5',
        props.class,
      )
    "
    aria-hidden="true"
  >
    <i
      v-for="bar in 3"
      :key="bar"
      :class="
        cn(
          'ui-activity-bar rounded-full bg-current',
          size === 'md' ? (bar === 2 ? 'h-3 w-0.5' : 'h-2 w-0.5') : bar === 2 ? 'h-2.5 w-0.5' : 'h-1.5 w-0.5',
          barClass,
        )
      "
    />
  </span>
</template>

<style scoped>
.ui-activity-bar {
  transform-origin: center;
  animation: ui-activity-bar 1.45s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

.ui-activity-bar:nth-child(2) {
  animation-delay: 150ms;
}

.ui-activity-bar:nth-child(3) {
  animation-delay: 300ms;
}

.ui-activity-spark {
  animation: ui-activity-spark 2.1s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

@keyframes ui-activity-bar {
  0%,
  100% {
    opacity: 0.34;
    transform: scaleY(0.5);
  }
  50% {
    opacity: 1;
    transform: scaleY(1);
  }
}

@keyframes ui-activity-spark {
  0%,
  100% {
    opacity: 0.58;
    transform: scale(0.92);
  }
  50% {
    opacity: 1;
    transform: scale(1.06);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-activity-bar,
  .ui-activity-spark {
    animation: none;
  }
}
</style>
