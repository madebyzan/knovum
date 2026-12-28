<script setup lang="ts">
/**
 * Structured thesis / claim mark: an architectural vertical standard carrying a geometric pennant.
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
    <path d="M6 4V20" />
    <path d="M6 5.25H18L15.25 9.5L18 13.75H6" fill="currentColor" fill-opacity="0.1" />
  </svg>
</template>
