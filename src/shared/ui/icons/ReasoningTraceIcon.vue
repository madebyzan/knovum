<script setup lang="ts">
/**
 * Stepped logical deduction trace: a vertical spine branching into progressive reasoning steps
 * terminating in a verified conclusion node.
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
    <path d="M5.5 5.5V16A2 2 0 0 0 7.5 18H14.5" />
    <path d="M5.5 6.5H13.5" />
    <path d="M5.5 12H16.5" />
    <circle cx="17.5" cy="18" r="2" fill="currentColor" fill-opacity="0.14" />
  </svg>
</template>
