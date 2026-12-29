<script setup lang="ts">
import { TabsList, TabsTrigger } from "reka-ui";

export interface UiSegmentedTabOption {
  value: string;
  label: string;
  badge?: string | number | undefined;
  invalid?: boolean | undefined;
  disabled?: boolean | undefined;
  testId?: string | undefined;
}

defineProps<{ label: string; items: readonly UiSegmentedTabOption[] }>();
</script>

<template>
  <TabsList
    :aria-label="label"
    class="flex gap-0.5 rounded-lg bg-surface-muted p-0.5 ring-1 ring-stroke-divider/80 select-none ring-inset"
  >
    <TabsTrigger
      v-for="item in items"
      :key="item.value"
      :value="item.value"
      :disabled="item.disabled ?? false"
      :data-testid="item.testId"
      class="flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 text-caption font-medium text-fg-tertiary transition-[color,background-color,box-shadow] duration-120 ease-standard hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus disabled:pointer-events-none disabled:opacity-40 data-[state=active]:bg-surface-raised data-[state=active]:text-fg-primary data-[state=active]:shadow-xs data-[state=active]:ring-1 data-[state=active]:ring-stroke-default/70 data-[state=active]:ring-inset"
    >
      <span class="truncate">{{ item.label }}</span>
      <span
        v-if="item.badge !== undefined"
        class="rounded px-1 py-px text-caption-sm text-fg-tertiary tabular-nums"
        >{{ item.badge }}</span
      >
      <span v-if="item.invalid" class="size-1.5 shrink-0 rounded-full bg-surface-danger" aria-hidden="true" />
    </TabsTrigger>
  </TabsList>
</template>
