<script setup lang="ts">
defineProps<{
  nodeWidth: number;
  /** Sources changed since the node was kept; the inspector lists them. */
  sourceUpdates: number;
  /** Outputs derived from the node; selecting it draws their lineage instead. */
  derivedOutputs: number;
}>();
</script>

<template>
  <!-- Seated as a quiet editorial colophon beneath the bottom-right corner so zero pixels of
       artwork or card content are ever occluded, while clamped inverse-zoom keeps overhang inside
       row/Section margins at every zoom level. -->
  <div
    v-if="sourceUpdates || derivedOutputs"
    aria-hidden="true"
    class="node-badges pointer-events-none absolute top-full right-0 z-20 flex items-center gap-1.5 text-[10.5px] leading-none font-medium tracking-[-0.01em] tabular-nums"
    :style="{ '--node-width': nodeWidth }"
  >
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
  /* Screen-sized at every zoom (exact 1/zoom cancels world scale with zero jitter), seated 5px
     beneath the bottom-right corner. Fades cleanly below 65% zoom or 110px card width so overview
     views stay pure artwork with zero overhang into neighboring rows. */
  transform-origin: top right;
  transform: scale(calc(1 / var(--canvas-zoom, 1))) translateY(5px);
  opacity: calc(
    clamp(0, (var(--node-width) * var(--canvas-zoom, 1) - 110) * 1000, 1) *
      clamp(0, (var(--canvas-zoom, 1) - 0.65) * 1000, 1)
  );
  transition: opacity 120ms ease-out;
}
</style>
