<script setup lang="ts">
interface HighlightedSegment {
  readonly text: string;
  readonly match: boolean;
}

defineProps<{ segments: readonly HighlightedSegment[] }>();
</script>

<template>
  <template v-for="(segment, index) in segments" :key="index">
    <mark
      v-if="segment.match"
      class="rounded-[3px] bg-surface-accent-subtle px-0.5 font-medium text-fg-accent"
    >
      {{ segment.text }}
    </mark>
    <template v-else>{{ segment.text }}</template>
  </template>
</template>
