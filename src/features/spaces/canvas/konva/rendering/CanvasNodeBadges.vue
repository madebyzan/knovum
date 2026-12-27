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
       material and straddles the bottom-right frame border (only 9px overhang, staying cleanly
       inside tight Section margins and row gaps without floating loose in whitespace). -->
  <div
    v-if="sourceUpdates || derivedOutputs"
    aria-hidden="true"
    class="node-badges pointer-events-none absolute top-full right-2.5 z-20 flex items-center gap-1 text-[10px] leading-none font-medium tracking-[-0.01em] tabular-nums"
    :style="{ '--node-width': nodeWidth }"
  >
    <span
      v-if="sourceUpdates"
      data-badge="source-updates"
      class="inline-flex h-4.5 items-center gap-1 rounded-full border border-stroke-warning/35 bg-surface-warning-subtle/95 px-1.5 text-fg-warning shadow-panel backdrop-blur-md"
    >
      <RefreshCw class="size-2.5 shrink-0" :stroke-width="2" aria-hidden="true" />
      <span>{{ sourceUpdates }}</span>
    </span>
    <span
      v-if="derivedOutputs"
      data-badge="derived-outputs"
      class="inline-flex h-4.5 items-center gap-1 rounded-full border border-stroke-strong/65 bg-surface-overlay/92 px-1.5 text-fg-secondary shadow-panel backdrop-blur-md"
    >
      <GitBranch class="size-2.5 shrink-0 text-fg-tertiary" :stroke-width="1.9" aria-hidden="true" />
      <span>{{ derivedOutputs }}</span>
    </span>
  </div>
</template>

<style scoped>
.node-badges {
  /* Centered vertically on the card's bottom border (9px overhang max) with exact 1/zoom scale
     for zero zoom jitter; fades cleanly below 104px card screen width. */
  transform-origin: right center;
  transform: translateY(-50%) scale(calc(1 / var(--canvas-zoom, 1)));
  opacity: clamp(0, calc((var(--node-width) * var(--canvas-zoom, 1) - 104) * 1000), 1);
  transition: opacity 120ms ease-out;
}
</style>
