<script setup lang="ts">
/**
 * Cross-space spatial portal mark: concentric arched gateway frames leading into a linked space,
 * visually distinct from browser external-link arrows.
 */
withDefaults(defineProps<{ strokeWidth?: number | string }>(), {
  strokeWidth: 1.6,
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
    <path d="M4.5 19.5V11a7.5 7.5 0 0 1 15 0v8.5" />
    <path d="M8.25 19.5V11.25a3.75 3.75 0 0 1 7.5 0v8.25" />
    <path d="M3 19.5h18" />
    <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
  </svg>
</template>
