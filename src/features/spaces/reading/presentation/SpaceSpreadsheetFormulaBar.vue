<script setup lang="ts">
import { Bookmark, Check, Copy, Highlighter, MessageSquarePlus, Search } from "@lucide/vue";
import { shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { ANNOTATION_HIGHLIGHT_SWATCHES } from "../../canvas/host/annotations/annotation-palette";

const props = defineProps<{
  address: string;
  formulaText: string;
  hasSelection: boolean;
  copied: boolean;
  findOpen: boolean;
  annotationsOpen: boolean;
  annotationCount: number;
}>();

const emit = defineEmits<{
  copy: [];
  highlight: [color: string];
  comment: [];
  toggleAnnotations: [];
  toggleFind: [];
}>();

const { t } = useI18n();
const pickingHighlight = shallowRef(false);

watch(
  () => props.hasSelection,
  (selected) => {
    if (!selected) pickingHighlight.value = false;
  },
);

function pickColor(hex: string) {
  pickingHighlight.value = false;
  emit("highlight", hex);
}
</script>

<template>
  <div
    class="flex h-8.5 shrink-0 items-center gap-2 border-b border-stroke-divider/70 bg-surface-raised px-3"
  >
    <span
      class="min-w-12 shrink-0 rounded-sm bg-surface-control px-1.5 py-0.5 text-center font-mono text-caption-sm font-medium text-fg-secondary"
    >
      {{ address }}
    </span>
    <span class="font-mono text-caption-sm font-medium text-fg-tertiary">fx</span>
    <span class="min-w-0 flex-1 truncate font-mono text-caption-sm text-fg-primary" :title="formulaText">
      {{ formulaText }}
    </span>
    <div class="flex shrink-0 items-center gap-0.5">
      <template v-if="hasSelection">
        <div
          v-if="pickingHighlight"
          class="mr-1 flex items-center gap-1 rounded-md bg-surface-control px-1.5 py-1"
        >
          <button
            v-for="hex in ANNOTATION_HIGHLIGHT_SWATCHES"
            :key="hex"
            type="button"
            :aria-label="t('spaces.inspector.reader.highlight')"
            class="size-3.5 rounded-full border border-black/15 transition-transform hover:scale-115"
            :style="{ backgroundColor: hex }"
            @click="pickColor(hex)"
          />
        </div>
        <UiIconButton
          :label="t('spaces.inspector.reader.highlight')"
          size="sm"
          tooltip
          :class="pickingHighlight && 'bg-surface-accent-subtle text-fg-accent'"
          @click="pickingHighlight = !pickingHighlight"
        >
          <Highlighter class="size-3.5" />
        </UiIconButton>
        <UiIconButton
          :label="t('spaces.inspector.reader.addComment')"
          size="sm"
          tooltip
          @click="emit('comment')"
        >
          <MessageSquarePlus class="size-3.5" />
        </UiIconButton>
        <UiIconButton
          :label="copied ? t('common.copied') : t('common.copy')"
          size="sm"
          tooltip
          @click="emit('copy')"
        >
          <Check v-if="copied" class="size-3.5 text-fg-accent" />
          <Copy v-else class="size-3.5" />
        </UiIconButton>
        <span class="mx-0.5 h-3.5 w-px bg-stroke-divider" />
      </template>
      <UiIconButton
        :label="t('spaces.inspector.reader.annotations')"
        size="sm"
        tooltip
        class="relative"
        :class="annotationsOpen && 'bg-surface-control text-fg-primary'"
        @click="emit('toggleAnnotations')"
      >
        <Bookmark class="size-3.5" />
        <span
          v-if="annotationCount > 0"
          class="absolute top-1 right-1 size-1.5 rounded-full bg-surface-accent"
        />
      </UiIconButton>
      <UiIconButton
        :label="t('spaces.inspector.reader.searchPlaceholder')"
        size="sm"
        tooltip
        :class="findOpen && 'bg-surface-control text-fg-primary'"
        @click="emit('toggleFind')"
      >
        <Search class="size-3.5" />
      </UiIconButton>
    </div>
  </div>
</template>
