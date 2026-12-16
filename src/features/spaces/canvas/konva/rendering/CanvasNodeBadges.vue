<script setup lang="ts">
import { FileClock, GitFork } from "@lucide/vue";

defineProps<{
  nodeWidth: number;
  /** Sources changed since the node was kept; the inspector lists them. */
  sourceUpdates: number;
  /** Outputs derived from the node; selecting it draws their lineage instead. */
  derivedOutputs: number;
}>();
</script>

<template>
  <!-- Floats cleanly above the top-right edge of the node (Figma frame-label plane) so card titles
       and artwork are never occluded. Pointer-events pass through to the node beneath. -->
  <div
    v-if="sourceUpdates || derivedOutputs"
    aria-hidden="true"
    class="node-badges pointer-events-none absolute right-0 bottom-full z-20 flex items-center gap-1.5 text-[11px] leading-none font-medium tabular-nums"
    :style="{ '--node-width': nodeWidth }"
  >
    <span
      v-if="sourceUpdates"
      data-badge="source-updates"
      class="flex h-[18px] items-center gap-1 rounded-full bg-surface-warning-subtle/95 px-1.5 text-fg-warning"
    >
      <FileClock class="size-2.5" :stroke-width="1.9" />
      {{ sourceUpdates }}
    </span>
    <span
      v-if="derivedOutputs"
      data-badge="derived-outputs"
      class="flex h-[18px] items-center gap-0.5 px-0.5 text-fg-tertiary/85"
    >
      <GitFork class="size-2.5" :stroke-width="1.8" />
      {{ derivedOutputs }}
    </span>
  </div>
</template>

<style scoped>
.node-badges {
  /* Screen-sized at every zoom, seated 4px above the node's top-right edge.
     Crisp binary visibility threshold at 56px screen width keeps zoomed-out overviews clean. */
  transform-origin: bottom right;
  transform: scale(calc(1 / var(--canvas-zoom))) translateY(-4px);
  opacity: clamp(0, calc((var(--node-width) * var(--canvas-zoom) - 56) * 1000), 1);
  transition: opacity 120ms ease-out;
}
</style>
