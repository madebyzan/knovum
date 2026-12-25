<script setup lang="ts">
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
  <!-- Seated as an editorial colophon beneath the bottom-right corner so the top edge stays
       exclusively reserved for live media status strips, scan filaments, and selection toolbars. -->
  <div
    v-if="sourceUpdates || derivedOutputs || publishedCount"
    aria-hidden="true"
    class="node-badges pointer-events-none absolute top-full right-0 z-20 flex items-center gap-1.5 text-[10.5px] leading-none font-medium tracking-[-0.01em] tabular-nums"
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
      class="flex h-[18px] items-center gap-[3px] rounded-full bg-surface-warning-subtle/95 px-1.5 text-fg-warning ring-1 ring-stroke-warning/20 ring-inset"
    >
      <svg class="size-[11px] shrink-0" viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <path
          d="M9.6 6a3.6 3.6 0 1 1-1.05-2.55"
          stroke="currentColor"
          stroke-width="1.35"
          stroke-linecap="round"
        />
        <path
          d="M8.75 1.85v1.85H6.9"
          stroke="currentColor"
          stroke-width="1.35"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      {{ sourceUpdates }}
    </span>
    <span
      v-if="derivedOutputs"
      data-badge="derived-outputs"
      class="flex h-[18px] items-center gap-[3px] px-0.5 text-fg-tertiary/85"
    >
      <svg class="size-[11px] shrink-0" viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <circle cx="2.75" cy="2.75" r="1.2" fill="currentColor" />
        <path
          d="M2.75 4.35v1.9A2.25 2.25 0 0 0 5 8.5h4.25"
          stroke="currentColor"
          stroke-width="1.3"
          stroke-linecap="round"
        />
        <path
          d="M7.35 6.6 9.35 8.5l-2 1.9"
          stroke="currentColor"
          stroke-width="1.3"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      {{ derivedOutputs }}
    </span>
  </div>
</template>

<style scoped>
.node-badges {
  /* Screen-sized at every zoom, seated 5px below the bottom-right corner.
     Crisp binary visibility threshold at 56px screen width keeps zoomed-out overviews clean. */
  transform-origin: top right;
  transform: scale(calc(1 / var(--canvas-zoom, 1))) translateY(5px);
  opacity: clamp(0, calc((var(--node-width) * var(--canvas-zoom, 1) - 56) * 1000), 1);
  transition: opacity 120ms ease-out;
}
</style>
