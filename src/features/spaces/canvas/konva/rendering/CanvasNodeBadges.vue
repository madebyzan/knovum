<script setup lang="ts">
import { GitBranch, RefreshCw } from "@lucide/vue";

defineProps<{
  nodeWidth: number;
  /** Sources changed since the node was kept; the inspector lists them. */
  sourceUpdates: number;
  /** Outputs derived from the node; selecting it draws their lineage instead. */
  derivedOutputs: number;
  /** Social publish records linked to this node. */
  publishedCount?: number;
  /** Source node was edited after its latest publication. */
  publishDrift?: boolean;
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
  <!-- Layer 2 (Swiss-Grid External Caption): sits cleanly flush beneath the bottom-left edge in
       card world coordinates — never breaking the card silhouette, never colliding with video's
       bottom-right duration badge or bottom-center connectors, and never inflating on zoom-out. -->
  <div
    v-if="sourceUpdates || derivedOutputs || publishedCount"
    aria-hidden="true"
    class="node-badges pointer-events-none absolute top-[calc(100%+5px)] left-0.5 z-20 flex items-center gap-2 text-caption-sm leading-none font-medium tabular-nums"
    :style="{ '--node-width': nodeWidth }"
  >
    <span
      v-if="publishedCount"
      data-badge="published-count"
      class="flex h-[18px] items-center gap-[3px] px-0.5"
      :class="publishDrift ? 'text-fg-warning' : 'text-fg-tertiary/85'"
    >
      <svg class="size-[11px] shrink-0" viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <path
          d="M2.2 9.8 9.8 2.2M4.4 2.2h5.4v5.4"
          stroke="currentColor"
          stroke-width="1.35"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      {{ publishedCount }}
    </span>
    <span
      v-if="sourceUpdates"
      data-badge="source-updates"
      class="inline-flex h-4.5 items-center gap-1 rounded-full bg-surface-warning-subtle/95 px-1.5 text-fg-warning ring-1 ring-stroke-warning/35 ring-inset"
    >
      <RefreshCw class="size-2.5 shrink-0" :stroke-width="2" aria-hidden="true" />
      <span>{{ sourceUpdates }}</span>
    </span>
    <span
      v-if="derivedOutputs"
      data-badge="derived-outputs"
      class="inline-flex items-center gap-1 text-fg-tertiary/85"
    >
      <GitBranch class="size-2.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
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
