<script setup lang="ts">
/**
 * Geometric broadcast mark on a 16px optical grid: a centered emitter dot with two symmetrical
 * pairs of open arcs representing multi-channel publishing and distribution.
 */
withDefaults(defineProps<{ strokeWidth?: number | string }>(), {
  strokeWidth: 1.5,
});
</script>

<template>
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
    <path d="M5.55 5.55a3.45 3.45 0 0 0 0 4.9" />
    <path d="M10.45 5.55a3.45 3.45 0 0 1 0 4.9" />
    <path d="M3.45 3.45a6.45 6.45 0 0 0 0 9.1" />
    <path d="M12.55 3.45a6.45 6.45 0 0 1 0 9.1" />
  </svg>
</template>
