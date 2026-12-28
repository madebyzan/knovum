<script setup lang="ts">
/**
 * AI provider hub mark: a central routing diamond connected cleanly to four endpoint nodes.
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
    <path d="M12 8.25L15.75 12L12 15.75L8.25 12Z" fill="currentColor" fill-opacity="0.12" />
    <path d="M12 4.25V8.25M12 15.75V19.75M4.25 12H8.25M15.75 12H19.75" />
    <circle cx="12" cy="3.75" r="1.25" fill="currentColor" stroke="none" />
    <circle cx="12" cy="20.25" r="1.25" fill="currentColor" stroke="none" />
    <circle cx="3.75" cy="12" r="1.25" fill="currentColor" stroke="none" />
    <circle cx="20.25" cy="12" r="1.25" fill="currentColor" stroke="none" />
  </svg>
</template>
