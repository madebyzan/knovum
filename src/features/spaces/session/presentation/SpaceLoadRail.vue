<script setup lang="ts">
import { useI18n } from "vue-i18n";

withDefaults(
  defineProps<{
    mode?: "indeterminate" | "complete";
  }>(),
  { mode: "indeterminate" },
);

const { t } = useI18n();
</script>

<template>
  <div
    class="space-load-rail pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden"
    :class="mode === 'complete' ? 'space-load-rail-complete' : ''"
    role="status"
    aria-live="polite"
    :aria-label="t('common.loading')"
  >
    <div
      class="h-full bg-surface-accent"
      :class="mode === 'complete' ? 'space-load-bar-complete w-full' : 'space-load-bar-indeterminate w-[38%]'"
    />
  </div>
</template>

<style scoped>
.space-load-rail {
  opacity: 1;
}

.space-load-rail-complete {
  animation: space-load-rail-fade 120ms ease-out 200ms forwards;
}

.space-load-bar-indeterminate {
  will-change: transform;
  animation: space-load-bar-sweep 1050ms cubic-bezier(0.35, 0, 0.25, 1) infinite;
}

.space-load-bar-complete {
  transform-origin: left center;
  will-change: transform;
  animation: space-load-bar-fill 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

@keyframes space-load-rail-fade {
  to {
    opacity: 0;
  }
}

@keyframes space-load-bar-sweep {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(365%);
  }
}

@keyframes space-load-bar-fill {
  0% {
    transform: scaleX(0.12);
  }
  100% {
    transform: scaleX(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .space-load-rail-complete {
    animation: space-load-rail-fade 120ms linear 120ms forwards;
  }
  .space-load-bar-indeterminate,
  .space-load-bar-complete {
    width: 100%;
    transform: none;
    animation: none;
  }
}
</style>
