<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";

import { cn } from "./cn";
import UiActivityMark from "./UiActivityMark.vue";

const props = withDefaults(
  defineProps<{
    /** Shows a leading activity mark (`true` or `"bars"` for breathing bars, `"spark"` for AI spark). */
    indicator?: boolean | "bars" | "spark";
    class?: HTMLAttributes["class"];
  }>(),
  {
    indicator: false,
  },
);

const markVariant = computed(() => (props.indicator === "spark" ? "spark" : "bars"));
</script>

<template>
  <span v-if="indicator" :class="cn('inline-flex max-w-full min-w-0 items-center gap-1.5', props.class)">
    <UiActivityMark :variant="markVariant" tone="muted" />
    <span class="ui-text-shimmer min-w-0 truncate"><slot /></span>
  </span>
  <span v-else :class="cn('ui-text-shimmer', props.class)"><slot /></span>
</template>
