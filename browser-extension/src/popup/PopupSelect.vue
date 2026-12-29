<script setup lang="ts">
import { Check, ChevronDown } from "@lucide/vue";
import {
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from "reka-ui";

export interface PopupSelectOption {
  readonly value: string;
  readonly label: string;
  readonly muted?: boolean;
}

defineProps<{
  modelValue: string;
  options: readonly PopupSelectOption[];
  label: string;
  placeholder: string;
  triggerClass?: string;
  contentClass?: string;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();
</script>

<template>
  <SelectRoot :model-value="modelValue" @update:model-value="(v) => emit('update:modelValue', String(v))">
    <SelectTrigger
      :aria-label="label"
      :class="[
        'inline-flex h-8 items-center rounded-lg border border-zinc-200/85 bg-white text-[12px] transition hover:border-zinc-300 hover:bg-zinc-50 focus:outline-none dark:border-white/12 dark:bg-zinc-900 dark:hover:border-white/20',
        triggerClass,
      ]"
    >
      <slot name="icon" />
      <SelectValue class="truncate" :placeholder="placeholder" />
      <ChevronDown class="ml-auto h-3 w-3 shrink-0 text-zinc-400" />
    </SelectTrigger>
    <SelectPortal>
      <SelectContent
        position="popper"
        :side-offset="6"
        :class="[
          'z-50 max-h-52 overflow-hidden rounded-xl border border-zinc-200/90 bg-white p-1 shadow-lg dark:border-white/12 dark:bg-zinc-900',
          contentClass ?? 'min-w-[160px]',
        ]"
      >
        <SelectViewport>
          <SelectItem
            v-for="opt in options"
            :key="opt.value"
            :value="opt.value"
            :class="[
              'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12px] outline-none data-[highlighted]:bg-zinc-100 dark:data-[highlighted]:bg-white/10',
              opt.muted ? 'text-zinc-500 dark:text-zinc-400' : 'text-zinc-700 dark:text-zinc-200',
            ]"
          >
            <SelectItemText class="truncate">{{ opt.label }}</SelectItemText>
            <SelectItemIndicator>
              <Check class="h-3.5 w-3.5 text-zinc-900 dark:text-zinc-100" />
            </SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
