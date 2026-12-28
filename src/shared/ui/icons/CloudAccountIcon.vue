<script setup lang="ts">
/**
 * Knovum Cloud account mark: a clean identity silhouette framed inside a subtle architectural ring.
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
    <circle cx="12" cy="12" r="8.25" />
    <circle cx="12" cy="9.5" r="2.5" fill="currentColor" fill-opacity="0.12" />
    <path d="M7.25 17.5A5.5 5.5 0 0 1 16.75 17.5" />
  </svg>
</template>
