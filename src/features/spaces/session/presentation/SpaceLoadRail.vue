<script setup lang="ts">
import { useI18n } from "vue-i18n";

const { t } = useI18n();
</script>

<template>
  <div
    class="space-load-rail pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden"
    role="status"
    aria-live="polite"
    :aria-label="t('common.loading')"
  >
    <div class="space-load-bar h-full w-[38%] bg-fg-tertiary/45" />
  </div>
</template>

<style scoped>
.space-load-rail {
  opacity: 0;
  animation: space-load-rail-reveal 160ms ease-out 140ms forwards;
}

.space-load-bar {
  will-change: transform;
  animation: space-load-bar-sweep 1150ms cubic-bezier(0.35, 0, 0.25, 1) 140ms infinite;
}

@keyframes space-load-rail-reveal {
  to {
    opacity: 1;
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

@media (prefers-reduced-motion: reduce) {
  .space-load-rail {
    opacity: 1;
    animation: none;
  }
  .space-load-bar {
    width: 100%;
    animation: none;
  }
}
</style>
