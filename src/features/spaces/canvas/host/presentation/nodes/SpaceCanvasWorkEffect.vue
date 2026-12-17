<script setup lang="ts">
import UiActivityMark from "../../../../../../shared/ui/UiActivityMark.vue";

defineProps<{ placement: "field" | "skeleton" | "inline" | "selection" }>();
</script>

<template>
  <UiActivityMark v-if="placement === 'inline'" size="sm" />
  <span
    v-else
    class="work-surface pointer-events-none absolute inset-0 overflow-hidden"
    :class="`work-surface--${placement}`"
    aria-hidden="true"
  >
    <i v-if="placement === 'field'" class="work-aura work-aura--primary" />
    <i v-if="placement === 'field'" class="work-aura work-aura--secondary" />
    <i class="work-sheen" />
    <i v-if="placement === 'field' || placement === 'selection'" class="work-edge" />
  </span>
</template>

<style scoped>
.work-surface--skeleton {
  background-color: var(--color-surface-skeleton);
}

.work-surface--field {
  background-color: var(--color-surface-muted);
}

.work-surface--selection {
  background-color: color-mix(in oklch, var(--color-surface-canvas) 16%, transparent);
}

/* Layered low-chroma atmospheric luminance behind active generation and processing work. */
.work-aura {
  position: absolute;
  inset: -35%;
  border-radius: 9999px;
  pointer-events: none;
  will-change: transform, opacity;
}

.work-aura--primary {
  background: radial-gradient(circle at 32% 38%, var(--knovum-work-aura) 0%, transparent 62%);
  animation: work-aura-drift 4.6s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite alternate;
}

.work-aura--secondary {
  background: radial-gradient(circle at 72% 68%, var(--knovum-work-aura-secondary) 0%, transparent 60%);
  animation: work-aura-counter 5.4s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite alternate;
}

/* Broad feathered diagonal silver sheen sweeping seamlessly without edge clipping on tall cards. */
.work-sheen {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -50%;
  width: 200%;
  background-image: linear-gradient(
    112deg,
    transparent 28%,
    var(--knovum-shimmer-sheen) 45%,
    var(--knovum-work-sheen) 50%,
    var(--knovum-shimmer-sheen) 55%,
    transparent 72%
  );
  transform: translateX(-50%);
  animation: work-sheen-sweep 1.95s cubic-bezier(0.4, 0, 0.2, 1) infinite;
  will-change: transform;
}

.work-surface--skeleton .work-sheen {
  animation-duration: 1.5s;
  animation-delay: -0.25s;
}

.work-surface--field .work-sheen {
  animation-duration: 2.4s;
}

.work-surface--selection .work-sheen {
  opacity: 0.72;
  animation-duration: 2s;
}

/* Quiet inner hairline defining the active work boundary without borrowing selection blue. */
.work-edge {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: inset 0 0 0 1px var(--color-stroke-strong);
  animation: work-edge-breathe 2.6s ease-in-out infinite;
}

.work-surface--selection .work-edge {
  box-shadow: inset 0 0 0 1px color-mix(in oklch, var(--color-stroke-accent) 40%, transparent);
}

@keyframes work-aura-drift {
  from {
    opacity: 0.72;
    transform: translate(-6%, -4%) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translate(8%, 6%) scale(1.08);
  }
}

@keyframes work-aura-counter {
  from {
    opacity: 0.58;
    transform: translate(6%, 5%) scale(1.04);
  }
  to {
    opacity: 0.95;
    transform: translate(-8%, -5%) scale(0.94);
  }
}

@keyframes work-sheen-sweep {
  0% {
    transform: translateX(-50%);
  }
  70%,
  100% {
    transform: translateX(50%);
  }
}

@keyframes work-edge-breathe {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .work-aura,
  .work-sheen,
  .work-edge {
    animation: none;
  }

  .work-sheen {
    display: none;
  }
}
</style>
