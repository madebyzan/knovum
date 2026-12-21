<script setup lang="ts">
import { FileText, GitBranch } from "@lucide/vue";
import { useI18n } from "vue-i18n";

export type MarkdownSurfaceViewMode = "document" | "mind-map";

defineProps<{
  viewMode: MarkdownSurfaceViewMode;
}>();

const emit = defineEmits<{
  select: [mode: MarkdownSurfaceViewMode];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    role="tablist"
    :aria-label="t('spaces.mindMap.viewToggle.label')"
    class="inline-flex h-6 items-center rounded-md bg-surface-control p-0.5"
  >
    <button
      type="button"
      role="tab"
      data-testid="editor-view-document"
      :aria-selected="viewMode === 'document'"
      class="inline-flex h-5 items-center gap-1 rounded px-2 text-caption-sm font-medium transition-colors duration-100 ease-standard"
      :class="
        viewMode === 'document'
          ? 'bg-surface-raised text-fg-primary shadow-control'
          : 'text-fg-secondary hover:text-fg-primary'
      "
      @click="emit('select', 'document')"
    >
      <FileText class="size-3" :stroke-width="1.6" />
      <span>{{ t("spaces.mindMap.viewToggle.document") }}</span>
    </button>
    <button
      type="button"
      role="tab"
      data-testid="editor-view-mind-map"
      :aria-selected="viewMode === 'mind-map'"
      class="inline-flex h-5 items-center gap-1 rounded px-2 text-caption-sm font-medium transition-colors duration-100 ease-standard"
      :class="
        viewMode === 'mind-map'
          ? 'bg-surface-raised text-fg-primary shadow-control'
          : 'text-fg-secondary hover:text-fg-primary'
      "
      @click="emit('select', 'mind-map')"
    >
      <GitBranch class="size-3" :stroke-width="1.6" />
      <span>{{ t("spaces.mindMap.viewToggle.mindMap") }}</span>
    </button>
  </div>
</template>
