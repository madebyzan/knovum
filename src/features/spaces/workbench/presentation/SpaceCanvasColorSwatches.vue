<script setup lang="ts">
import { Check } from "@lucide/vue";
import { computed } from "vue";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import {
  NODE_ACTION_LABEL_CLASS,
  nodeActionLabelState,
} from "../../canvas/host/presentation/selection/node-action-label";

interface CanvasColorOption {
  value: string;
  label: string;
  color: string;
}

const props = defineProps<{
  label: string;
  options: readonly CanvasColorOption[];
  selected: string;
  labeled?: boolean;
  compact?: boolean;
  /** The unlabeled trigger matches the bar it sits in. */
  size?: "sm" | "md";
  columns?: 6;
}>();
const emit = defineEmits<{ select: [value: string] }>();
const selectedColor = computed(() => props.options.find(({ value }) => value === props.selected)?.color);
</script>

<template>
  <UiPopover side="top" align="center" :side-offset="5" class="p-0.5">
    <template #trigger>
      <UiTooltip v-if="labeled" :text="label" side="top" :disabled="!compact">
        <UiButton
          variant="ghost"
          size="sm"
          class="h-(--knovum-control-height-md) shadow-none"
          :aria-label="label"
        >
          <span
            class="size-3.5 rounded-full ring-1 ring-stroke-default"
            :style="{ backgroundColor: selectedColor }"
          />
          <span :class="[NODE_ACTION_LABEL_CLASS, nodeActionLabelState(compact ? 'compact' : 'expanded')]">{{
            label
          }}</span>
        </UiButton>
      </UiTooltip>
      <UiIconButton v-else :label="label" tooltip :size="size ?? 'sm'">
        <span
          class="rounded-full ring-1 ring-stroke-default"
          :class="size === 'md' ? 'size-4.5' : 'size-4'"
          :style="{ backgroundColor: selectedColor }"
        />
      </UiIconButton>
    </template>
    <div class="gap-0.5" :class="columns === 6 ? 'grid grid-cols-6' : 'flex items-center'">
      <UiTooltip v-for="option in options" :key="option.value" :text="option.label" side="top">
        <button
          type="button"
          class="grid size-5 place-items-center rounded-md transition-colors duration-100 outline-none hover:bg-surface-control-hover focus-visible:ring-2 focus-visible:ring-stroke-focus"
          :aria-label="option.label"
          :aria-pressed="selected === option.value"
          @click="emit('select', option.value)"
        >
          <span
            class="grid size-4 place-items-center rounded-full ring-1 ring-stroke-default"
            :style="{ backgroundColor: option.color }"
          >
            <Check
              v-if="selected === option.value"
              class="size-3 text-fg-on-image drop-shadow-sm"
              :stroke-width="2"
            />
          </span>
        </button>
      </UiTooltip>
    </div>
  </UiPopover>
</template>
