<script setup lang="ts">
/**
 * Knovum's signature intelligence mark on Lucide's 24px optical grid: a sculpted four-point nova
 * star with a subtle luminous fill paired with a companion spark, echoing Know + Novum.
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
      d="M11 4.25C11.55 9.15 14.85 12.45 19.75 13C14.85 13.55 11.55 16.85 11 21.75C10.45 16.85 7.15 13.55 2.25 13C7.15 12.45 10.45 9.15 11 4.25Z"
      fill="currentColor"
      fill-opacity="0.12"
    />
    <path
      d="M18.75 3.25C18.95 4.85 19.9 5.8 21.5 6C19.9 6.2 18.95 7.15 18.75 8.75C18.55 7.15 17.6 6.2 16 6C17.6 5.8 18.55 4.85 18.75 3.25Z"
      fill="currentColor"
      stroke="none"
    />
  </svg>
</template>
