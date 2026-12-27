<script setup lang="ts">
import { GitBranch, RefreshCw } from "@lucide/vue";

defineProps<{
  nodeWidth: number;
  /** Sources changed since the node was kept; the inspector lists them. */
  sourceUpdates: number;
  /** Outputs derived from the node; selecting it draws their lineage instead. */
  derivedOutputs: number;
}>();
</script>

<template>
  <!-- Layer 1 (Frame Signal): subtle 1px amber inset ring stays visible at every zoom level whenever
       a derived node's source has changed. -->
  <div
    v-if="sourceUpdates"
    aria-hidden="true"
    data-frame-signal="source-updates"
    class="pointer-events-none absolute inset-0 z-10 rounded-lg ring-1 ring-stroke-warning/55 ring-inset"
  />
  <!-- Layer 2 (Edge-Straddling Frosted Micro-Capsule): shares CanvasStatusChip's frosted overlay
       material and world-space coordinate system, straddling the bottom-right border (10px world
       overhang at every zoom level, staying cleanly inside tight Section margins and row gaps). -->
  <div
    v-if="sourceUpdates || derivedOutputs"
    aria-hidden="true"
    class="node-badges pointer-events-none absolute top-full right-2.5 z-20 flex -translate-y-1/2 items-center gap-1 text-caption-sm leading-none font-medium tabular-nums"
    :style="{ '--node-width': nodeWidth }"
  >
    <span
      v-if="sourceUpdates"
      data-badge="source-updates"
      class="inline-flex h-5 items-center gap-1 rounded-full bg-surface-warning-subtle/95 px-1.5 text-fg-warning shadow-panel ring-1 ring-stroke-warning/40 backdrop-blur-md ring-inset"
    >
      <RefreshCw class="size-2.5 shrink-0" :stroke-width="2" aria-hidden="true" />
      <span>{{ sourceUpdates }}</span>
    </span>
    <span
      v-if="derivedOutputs"
      data-badge="derived-outputs"
      class="inline-flex h-5 items-center gap-1 rounded-full bg-surface-overlay/95 px-1.5 text-fg-secondary shadow-panel ring-1 ring-stroke-default backdrop-blur-md ring-inset"
    >
      <GitBranch class="size-2.5 shrink-0 text-fg-tertiary" :stroke-width="1.9" aria-hidden="true" />
      <span>{{ derivedOutputs }}</span>
    </span>
  </div>
</template>

<style scoped>
.node-badges {
  opacity: clamp(0, calc((var(--node-width) * var(--canvas-zoom, 1) - 104) * 1000), 1);
  transition: opacity 120ms ease-out;
}
</style>
