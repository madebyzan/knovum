<script setup lang="ts">
import type { HTMLAttributes } from "vue";

import { cn } from "./cn";

const ROUNDED_CLASSES = {
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  full: "rounded-full",
} as const;

const props = withDefaults(
  defineProps<{
    rounded?: keyof typeof ROUNDED_CLASSES;
    /** Optional phase delay in milliseconds for cascading multi-line skeletons. */
    delayMs?: number | undefined;
    class?: HTMLAttributes["class"];
  }>(),
  {
    rounded: "md",
    delayMs: undefined,
  },
);
</script>

<template>
  <div
    aria-hidden="true"
    :class="
      cn('ui-skeleton relative overflow-hidden bg-surface-skeleton', ROUNDED_CLASSES[rounded], props.class)
    "
    :style="delayMs ? { '--ui-skeleton-delay': `${delayMs}ms` } : undefined"
  />
</template>

<style scoped>
.ui-skeleton::after {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: -50%;
  width: 200%;
  background-image: linear-gradient(
    var(--knovum-sheen-angle),
    transparent 28%,
    var(--knovum-shimmer-sheen) 50%,
    transparent 72%
  );
  transform: translateX(-50%);
  animation: knovum-sheen-sweep var(--knovum-sheen-duration) var(--ease-loop) infinite;
  animation-delay: var(--ui-skeleton-delay, 0ms);
  will-change: transform;
}

@media (prefers-reduced-motion: reduce) {
  .ui-skeleton::after {
    animation: none;
    display: none;
  }
}
</style>
