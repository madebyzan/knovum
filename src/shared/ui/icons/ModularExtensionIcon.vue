<script setup lang="ts">
/**
 * Modular extension mark: three aligned architectural grid blocks framing a fourth docked module.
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
    <rect x="4" y="4.5" width="6.25" height="6.25" rx="1.5" />
    <rect x="4" y="13.75" width="6.25" height="6.25" rx="1.5" />
    <rect x="13.25" y="13.75" width="6.25" height="6.25" rx="1.5" />
    <rect x="14.25" y="3.5" width="6.25" height="6.25" rx="1.5" fill="currentColor" fill-opacity="0.14" />
  </svg>
</template>
