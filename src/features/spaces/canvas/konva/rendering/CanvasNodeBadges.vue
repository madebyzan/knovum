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
  <!-- Layer 1 (Frame Signal): subtle amber inset ring stays visible at every zoom level whenever
       a derived node's source has changed, without occluding content or overflowing neighbors. -->
  <div
    v-if="sourceUpdates"
    aria-hidden="true"
    data-frame-signal="source-updates"
    class="pointer-events-none absolute inset-0 z-10 rounded-lg ring-[1.5px] ring-stroke-warning/60 ring-inset"
  />
  <!-- Layer 2 (Bottom-Right Colophon Rail): aligned pixel-for-pixel with the bottom-left media
       status rail (`top: 100%`, `pt-[6px]`, `h-5`) so the top edge belongs exclusively to Section
       headers and selection chrome, and zero artwork pixels are ever occluded. -->
  <div
    v-if="sourceUpdates || derivedOutputs"
    aria-hidden="true"
    class="node-badges pointer-events-none absolute top-full right-0 z-20 flex items-center gap-1.5 pt-[6px] text-[10.5px] leading-none font-medium tracking-[-0.01em] tabular-nums"
    :style="{ '--node-width': nodeWidth }"
  >
    <span
      v-if="sourceUpdates"
      data-badge="source-updates"
      class="flex h-5 items-center gap-[3px] rounded-full bg-surface-warning-subtle/95 px-1.5 text-fg-warning ring-1 ring-stroke-warning/25 ring-inset"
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
      class="flex h-5 items-center gap-[3px] px-0.5 text-fg-tertiary/85"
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
  /* Exact 1/zoom cancels world scale with zero zoom jitter; shares the 6px top padding and 20px
     height of the bottom-left status rail for symmetric bottom-edge alignment. Fades cleanly below
     96px card screen width while the Layer 1 amber ring remains visible at any zoom. */
  transform-origin: top right;
  transform: scale(calc(1 / var(--canvas-zoom, 1)));
  opacity: clamp(0, calc((var(--node-width) * var(--canvas-zoom, 1) - 96) * 1000), 1);
  transition: opacity 120ms ease-out;
}
</style>
