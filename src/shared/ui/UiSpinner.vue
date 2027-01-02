<script setup lang="ts">
import { clamp } from "es-toolkit";
import { computed, type HTMLAttributes } from "vue";
import { useI18n } from "vue-i18n";

import { cn } from "./cn";

const SIZE_CLASSES = {
  xs: "size-3",
  sm: "size-3.5",
  md: "size-4",
  lg: "size-5",
} as const;

const TONE_CLASSES = {
  accent: "text-fg-accent",
  faint: "text-fg-tertiary",
  muted: "text-fg-secondary",
  current: "text-current",
} as const;

const RING_RADIUS = 9;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const INDETERMINATE_ARC_DASH = `${(RING_CIRCUMFERENCE * 0.28).toFixed(2)} ${RING_CIRCUMFERENCE.toFixed(2)}`;

const props = withDefaults(
  defineProps<{
    label?: string | undefined;
    size?: keyof typeof SIZE_CLASSES | undefined;
    tone?: keyof typeof TONE_CLASSES | undefined;
    /** Optional 0–100 determinate progress; renders an anchored radial progress ring instead of spinning. */
    progress?: number | undefined;
    /** Marks the indicator as decorative when adjacent text or `aria-busy` already conveys loading. */
    decorative?: boolean | undefined;
    class?: HTMLAttributes["class"];
  }>(),
  {
    label: undefined,
    size: "md",
    tone: "muted",
    progress: undefined,
    decorative: false,
  },
);

function tryUseTranslator(): ((key: string) => string) | undefined {
  try {
    return useI18n().t;
  } catch {
    return undefined;
  }
}

const translate = tryUseTranslator();
const clampedProgress = computed(() =>
  props.progress === undefined ? undefined : Math.round(clamp(props.progress, 0, 100)),
);
const isDeterminate = computed(() => clampedProgress.value !== undefined);
const strokeDashoffset = computed(() =>
  clampedProgress.value === undefined ? undefined : RING_CIRCUMFERENCE * (1 - clampedProgress.value / 100),
);
const accessibleLabel = computed(() => {
  if (props.decorative) return undefined;
  return props.label ?? translate?.("common.loading") ?? "Loading";
});
</script>

<template>
  <svg
    :class="
      cn(
        'shrink-0',
        !isDeterminate && 'ui-spinner-rotator',
        SIZE_CLASSES[size],
        TONE_CLASSES[tone],
        props.class,
      )
    "
    viewBox="0 0 24 24"
    fill="none"
    :role="decorative ? undefined : isDeterminate ? 'progressbar' : 'status'"
    :aria-hidden="decorative ? 'true' : undefined"
    :aria-label="accessibleLabel"
    :aria-valuenow="isDeterminate ? clampedProgress : undefined"
    :aria-valuemin="isDeterminate ? 0 : undefined"
    :aria-valuemax="isDeterminate ? 100 : undefined"
  >
    <circle cx="12" cy="12" :r="RING_RADIUS" stroke="currentColor" stroke-width="2" class="opacity-18" />
    <circle
      cx="12"
      cy="12"
      :r="RING_RADIUS"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      :stroke-dasharray="isDeterminate ? RING_CIRCUMFERENCE : INDETERMINATE_ARC_DASH"
      :stroke-dashoffset="strokeDashoffset"
      :class="
        isDeterminate
          ? 'origin-center -rotate-90 transition-[stroke-dashoffset] duration-200 ease-standard'
          : undefined
      "
    />
  </svg>
</template>

<style scoped>
/* Calm, constant-velocity hairline arc tailored for native macOS/desktop chrome (zero Material bounce). */
.ui-spinner-rotator {
  transform-box: border-box;
  transform-origin: center;
  animation: ui-spinner-rotate 0.8s linear infinite;
}

@keyframes ui-spinner-rotate {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-spinner-rotator {
    animation: none;
  }
}
</style>
