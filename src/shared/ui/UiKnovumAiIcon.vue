<script setup lang="ts">
/**
 * Knovum's architectural prism mark on Lucide's 24px optical grid: two 180°-symmetric interlocking
 * folded planes echoing the Knovum app icon — crisp monochrome hairline strokes with zero sparkle cliché.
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
    <path
      d="M12.5 8.5V4.5a1 1 0 0 0-1.5-.86L5.5 6.82a1.5 1.5 0 0 0-.75 1.3v6.56a1.5 1.5 0 0 0 .75 1.3l4.25 2.45"
    />
    <path
      d="M11.5 15.5v4a1 1 0 0 0 1.5.86l5.5-3.18a1.5 1.5 0 0 0 .75-1.3V9.32a1.5 1.5 0 0 0-.75-1.3l-4.25-2.45"
    />
  </svg>
</template>
