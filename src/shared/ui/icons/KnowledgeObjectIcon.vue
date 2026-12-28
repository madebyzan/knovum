<script setup lang="ts">
/**
 * Structured knowledge object mark: a faceted geometric hexagon enclosing a grounded core node.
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
    <path d="M12 3.5L19.25 7.75V16.25L12 20.5L4.75 16.25V7.75Z" />
    <circle cx="12" cy="12" r="2.25" fill="currentColor" fill-opacity="0.16" />
  </svg>
</template>
