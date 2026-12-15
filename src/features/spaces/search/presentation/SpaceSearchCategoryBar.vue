<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { SEARCH_CATEGORY_LABEL_KEY, type SearchCategory } from "../search-category";

defineProps<{
  categories: readonly SearchCategory[];
  counts: Readonly<Record<SearchCategory, number>>;
  modelValue: SearchCategory;
}>();

const emit = defineEmits<{ "update:modelValue": [value: SearchCategory] }>();
const { t } = useI18n();
</script>

<template>
  <div
    v-if="categories.length > 0"
    data-testid="search-category-filters"
    class="flex [scrollbar-width:none] items-center gap-1.5 overflow-x-auto border-b border-stroke-divider bg-surface-panel/45 px-4 py-1.5 [&::-webkit-scrollbar]:hidden"
  >
    <button
      v-for="item in categories"
      :key="item"
      type="button"
      :data-testid="`search-filter-${item}`"
      :aria-pressed="modelValue === item"
      class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption-sm font-medium transition-colors duration-120 ease-standard"
      :class="
        modelValue === item
          ? 'bg-surface-accent-subtle text-fg-accent ring-1 ring-stroke-accent/25 ring-inset'
          : 'text-fg-secondary hover:bg-surface-control hover:text-fg-primary'
      "
      @mousedown.prevent
      @click="emit('update:modelValue', item)"
    >
      <span>{{ t(SEARCH_CATEGORY_LABEL_KEY[item]) }}</span>
      <span class="tabular-nums opacity-65">{{ counts[item] }}</span>
    </button>
  </div>
</template>
