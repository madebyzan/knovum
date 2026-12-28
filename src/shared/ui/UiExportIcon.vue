<script setup lang="ts">
/**
 * File-export tray on a 16px optical grid: a downward arrow landing inside an open-top rounded
 * tray, visually distinct from broadcast/publishing actions.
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
    <path d="M8 2.25V9.75" />
    <path d="M5.25 7L8 9.75L10.75 7" />
    <path d="M2.5 10.25V12A1.75 1.75 0 0 0 4.25 13.75H11.75A1.75 1.75 0 0 0 13.5 12V10.25" />
  </svg>
</template>
