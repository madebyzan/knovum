<script setup lang="ts">
import UiShimmerText from "../../../../shared/ui/UiShimmerText.vue";
import UiSkeleton from "../../../../shared/ui/UiSkeleton.vue";

defineProps<{
  count: number;
  label?: string | undefined;
  testId: string;
}>();
</script>

<template>
  <div :data-testid="testId" class="space-y-1 px-2.5 py-2">
    <div v-if="label" class="pb-1.5">
      <UiShimmerText indicator="spark" class="text-caption-sm font-medium">{{ label }}</UiShimmerText>
    </div>
    <div v-for="step in count" :key="step" class="flex items-start gap-3 py-1.5">
      <UiSkeleton class="size-9 shrink-0 rounded-lg" :delay-ms="step * 90" />
      <div class="min-w-0 flex-1 space-y-1.5 pt-0.5">
        <div class="flex items-center justify-between gap-4">
          <UiSkeleton class="h-3.5 w-2/5" :delay-ms="step * 90" />
          <UiSkeleton class="h-3 w-12" :delay-ms="step * 90 + 30" />
        </div>
        <UiSkeleton class="h-3 w-5/6" :delay-ms="step * 90 + 60" />
      </div>
    </div>
  </div>
</template>
