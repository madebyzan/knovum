<script setup lang="ts">
import UiShimmerText from "../../../../shared/ui/UiShimmerText.vue";

defineProps<{
  /** Shows the three-stroke breathing mark in the leading 14px icon slot. */
  indicator?: boolean;
}>();
</script>

<template>
  <UiShimmerText :indicator="indicator" bar-class="conversation-work-mark">
    <slot />
  </UiShimmerText>
</template>
