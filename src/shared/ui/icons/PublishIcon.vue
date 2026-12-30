<script setup lang="ts">
/**
 * Multi-channel publishing mark on Lucide's 24px optical grid: a grounded work frame backed by a
 * stacked channel sheet with a crisp outward dispatch arrow, echoing Knovum's multi-platform
 * publishing workflow without radio-wave or paper-plane clichés.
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
    <rect x="3.75" y="6.75" width="13.5" height="13.5" rx="3" />
    <path d="M8 3.75h9a3.25 3.25 0 0 1 3.25 3.25v9" />
    <path d="M8.25 15.75 12.75 11.25" />
    <path d="M9.25 11.25h3.5v3.5" />
  </svg>
</template>
