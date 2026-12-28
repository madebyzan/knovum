<script setup lang="ts">
/**
 * Autonomous agent runtime mark: a minimal command execution frame with a directional dispatch
 * chevron and active execution bar.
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
    <rect x="3.5" y="4.5" width="17" height="15" rx="3.25" />
    <path d="M8.25 9.5L11.25 12L8.25 14.5" />
    <path d="M13 14.5H16" />
  </svg>
</template>
