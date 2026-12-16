<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { SEARCH_CATEGORY_LABEL_KEY, type SearchCategory } from "../search-category";

defineProps<{
  categories: readonly SearchCategory[];
  counts: Record<SearchCategory, number>;
}>();

const activeCategory = defineModel<SearchCategory>({ required: true });
const { t } = useI18n();
</script>

<template>
  <div
    v-if="categories.length > 0"
    role="tablist"
    class="flex flex-wrap items-center gap-1 border-b border-stroke-divider px-3.5 py-2"
  >
    <button
      v-for="category in categories"
      :key="category"
      type="button"
      role="tab"
      :aria-selected="activeCategory === category"
      class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-caption font-medium transition-colors duration-100 ease-standard"
      :class="
        activeCategory === category
          ? 'bg-surface-accent-subtle text-fg-accent ring-1 ring-stroke-accent/25 ring-inset'
          : 'text-fg-secondary hover:bg-surface-control hover:text-fg-primary'
      "
      @mousedown.prevent
      @click="activeCategory = category"
    >
      <span>{{ t(SEARCH_CATEGORY_LABEL_KEY[category]) }}</span>
      <span class="text-caption-sm tabular-nums opacity-75">{{ counts[category] }}</span>
    </button>
  </div>
</template>
