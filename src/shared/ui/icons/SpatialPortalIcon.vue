<script setup lang="ts">
/**
 * Cross-space spatial portal mark: an open architectural viewport with a diagonal transit vector.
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
    <path
      d="M13 4.5H6.75A2.25 2.25 0 0 0 4.5 6.75V17.25A2.25 2.25 0 0 0 6.75 19.5H17.25A2.25 2.25 0 0 0 19.5 17.25V11"
    />
    <path d="M8.5 15.5V12.5A1.5 1.5 0 0 1 10 11H11.5" />
    <path d="M11.5 12.5L19.5 4.5" />
    <path d="M15 4.5H19.5V9" />
  </svg>
</template>
