<script setup lang="ts">
/**
 * Semantic relation nexus mark: two linked knowledge nodes bridged by a crisp vector connector.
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
    <circle cx="7.25" cy="15.75" r="2.5" fill="currentColor" fill-opacity="0.12" />
    <circle cx="16.75" cy="8.25" r="2.5" fill="currentColor" fill-opacity="0.12" />
    <path d="M9.35 14.1L14.65 9.9" />
    <circle cx="7.25" cy="6.75" r="1.25" fill="currentColor" stroke="none" />
    <circle cx="16.75" cy="17.25" r="1.25" fill="currentColor" stroke="none" />
  </svg>
</template>
