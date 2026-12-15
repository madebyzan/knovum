<script setup lang="ts">
import UiSkeleton from "../../../../shared/ui/UiSkeleton.vue";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";

defineProps<{
  count: number;
  label?: string | undefined;
  testId: string;
}>();
</script>

<template>
  <div :data-testid="testId" class="space-y-1.5 px-2.5 py-2">
    <div v-if="label" class="flex items-center gap-2 text-caption-sm text-fg-tertiary">
      <UiSpinner size="sm" />
      <span>{{ label }}</span>
    </div>
    <div v-for="step in count" :key="step" class="flex items-start gap-2.5 py-1">
      <UiSkeleton class="size-8 shrink-0" :delay-ms="step * 90" />
      <div class="flex-1 space-y-1.5">
        <UiSkeleton class="h-3.5 w-2/5" :delay-ms="step * 90" />
        <UiSkeleton class="h-3 w-4/5" :delay-ms="step * 90 + 45" />
      </div>
    </div>
  </div>
</template>
