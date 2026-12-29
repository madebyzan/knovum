<script setup lang="ts" generic="T extends string">
import { ToggleGroupItem, ToggleGroupRoot } from "reka-ui";
import type { Component } from "vue";

interface SegmentedOption<V extends string = string> {
  value: V;
  label?: string | undefined;
  title?: string | undefined;
  icon?: Component | undefined;
}

withDefaults(
  defineProps<{
    modelValue: T;
    options: readonly SegmentedOption<T>[];
    size?: "sm" | "md";
    iconOnly?: boolean;
    disabled?: boolean;
    ariaLabel?: string | undefined;
  }>(),
  { size: "md", iconOnly: false, disabled: false },
);

const emit = defineEmits<{ "update:modelValue": [value: T] }>();

function handleUpdate(value: unknown) {
  if (typeof value === "string" && value.length > 0) emit("update:modelValue", value as T);
}
</script>

<template>
  <ToggleGroupRoot
    type="single"
    :model-value="modelValue"
    :disabled="disabled"
    :aria-label="ariaLabel"
    class="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-surface-muted p-0.5 ring-1 ring-stroke-divider/80 select-none ring-inset"
    :class="disabled && 'opacity-55'"
    @update:model-value="handleUpdate"
  >
    <ToggleGroupItem
      v-for="option in options"
      :key="option.value"
      :value="option.value"
      :disabled="disabled"
      :title="option.title ?? option.label"
      :aria-label="option.title ?? option.label"
      class="inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-[background-color,color,box-shadow] duration-120 ease-standard outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus disabled:pointer-events-none"
      :class="[
        size === 'sm' ? 'h-6 text-caption-sm' : 'h-7 text-caption',
        iconOnly ? (size === 'sm' ? 'w-6 px-0' : 'w-7 px-0') : 'px-2.5',
        modelValue === option.value
          ? 'bg-surface-raised text-fg-primary shadow-xs ring-1 ring-stroke-default/70 ring-inset'
          : 'text-fg-tertiary hover:text-fg-primary',
      ]"
    >
      <component
        :is="option.icon"
        v-if="option.icon"
        :class="iconOnly ? 'size-3.5' : 'size-3'"
        :stroke-width="1.65"
      />
      <span v-if="!iconOnly && option.label" class="truncate">{{ option.label }}</span>
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>
