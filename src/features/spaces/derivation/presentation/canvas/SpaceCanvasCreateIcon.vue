<script setup lang="ts">
/**
 * Knovum's artifact creation mark on Lucide's 24px optical grid:
 * an architectural canvas frame with a folded drafting corner and centered creation cross.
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
      d="M14 4.25H7.25A2.75 2.75 0 0 0 4.5 7V17A2.75 2.75 0 0 0 7.25 19.75H16.75A2.75 2.75 0 0 0 19.5 17V9.75L14 4.25Z"
    />
    <path d="M14 4.25V9.75H19.5" />
    <path d="M11 11.25V16.25M8.5 13.75H13.5" />
  </svg>
</template>
