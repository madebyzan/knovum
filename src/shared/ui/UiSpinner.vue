<script setup lang="ts">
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

const props = withDefaults(
  defineProps<{
    label?: string | undefined;
    size?: keyof typeof SIZE_CLASSES | undefined;
    tone?: keyof typeof TONE_CLASSES | undefined;
    class?: HTMLAttributes["class"];
  }>(),
  {
    label: undefined,
    size: "md",
    tone: "muted",
  },
);

const { t } = useI18n();
const accessibleLabel = computed(() => props.label ?? t("common.loading"));
</script>

<template>
  <svg
    :class="
      cn(
        'ui-spinner-rotator shrink-0',
        SIZE_CLASSES[size ?? 'md'],
        TONE_CLASSES[tone ?? 'muted'],
        props.class,
      )
    "
    viewBox="0 0 24 24"
    fill="none"
    role="status"
    :aria-label="accessibleLabel"
  >
    <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.1" class="opacity-15" />
    <circle
      cx="12"
      cy="12"
      r="9"
      stroke="currentColor"
      stroke-width="2.1"
      stroke-linecap="round"
      class="ui-spinner-arc"
    />
  </svg>
</template>

<style scoped>
.ui-spinner-rotator {
  transform-box: border-box;
  transform-origin: center;
  animation: ui-spinner-rotate 1.45s linear infinite;
}

.ui-spinner-arc {
  stroke-dasharray: 12 57;
  stroke-dashoffset: 0;
  animation: ui-spinner-dash 1.45s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

@keyframes ui-spinner-rotate {
  to {
    transform: rotate(360deg);
  }
}

@keyframes ui-spinner-dash {
  0% {
    stroke-dasharray: 8 57;
    stroke-dashoffset: 0;
  }
  50% {
    stroke-dasharray: 40 57;
    stroke-dashoffset: -14;
  }
  100% {
    stroke-dasharray: 8 57;
    stroke-dashoffset: -56.55;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-spinner-rotator,
  .ui-spinner-arc {
    animation: none;
  }

  .ui-spinner-arc {
    stroke-dasharray: 34 57;
  }
}
</style>
