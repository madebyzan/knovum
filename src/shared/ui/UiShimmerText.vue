<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";

import { cn } from "./cn";
import UiActivityMark from "./UiActivityMark.vue";

const props = withDefaults(
  defineProps<{
    /** Shows a leading activity mark (`true` or `"bars"` for breathing bars, `"spark"` for AI spark). */
    indicator?: boolean | "bars" | "spark";
    barClass?: string | undefined;
    class?: HTMLAttributes["class"];
  }>(),
  {
    indicator: false,
    barClass: undefined,
  },
);

const markVariant = computed(() => (props.indicator === "spark" ? "spark" : "bars"));
</script>

<template>
  <span v-if="indicator" :class="cn('inline-flex max-w-full min-w-0 items-center gap-1.5', props.class)">
    <UiActivityMark :variant="markVariant" :bar-class="barClass" class="text-fg-secondary" />
    <span class="ui-shimmer-text min-w-0 truncate"><slot /></span>
  </span>
  <span v-else :class="cn('ui-shimmer-text', props.class)"><slot /></span>
</template>

<style scoped>
/*
 * Active status copy reads as quiet secondary ink with a single specular highlight band sweeping
 * across it. Keeping the band neutral (tertiary -> primary) maintains desktop restraint while
 * reading unmistakably alive at a glance.
 */
.ui-shimmer-text {
  display: inline-block;
  max-width: 100%;
  color: var(--color-fg-secondary);
  background-image: linear-gradient(
    90deg,
    var(--color-fg-tertiary) 0%,
    var(--color-fg-secondary) 36%,
    var(--color-fg-primary) 50%,
    var(--color-fg-secondary) 64%,
    var(--color-fg-tertiary) 100%
  );
  background-size: 240% 100%;
  background-position: 100% 0;
  background-clip: text;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: ui-shimmer-sweep 1.85s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

@keyframes ui-shimmer-sweep {
  0% {
    background-position: 100% 0;
  }
  100% {
    background-position: 0% 0;
  }
}

@media (prefers-reduced-motion: reduce), (forced-colors: active) {
  .ui-shimmer-text {
    animation: none;
    background-image: none;
    -webkit-text-fill-color: currentColor;
  }
}
</style>
