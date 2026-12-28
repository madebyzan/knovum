<script setup lang="ts">
/**
 * Source-to-artifact derivation lineage mark: an origin source node branching cleanly into a
 * distilled derived artifact frame.
 */
withDefaults(defineProps<{ strokeWidth?: number | string }>(), {
  strokeWidth: 1.65,
});
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <circle cx="6.5" cy="6.5" r="2.25" />
    <path d="M6.5 8.75V18" />
    <path d="M8.75 6.5H12.25A3.25 3.25 0 0 1 15.5 9.75V13.25" />
    <rect x="12.25" y="13.25" width="6.5" height="6.5" rx="1.75" fill="currentColor" fill-opacity="0.12" />
  </svg>
</template>
