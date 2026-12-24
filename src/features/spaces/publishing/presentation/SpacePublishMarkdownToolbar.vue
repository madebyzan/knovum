<script lang="ts">
export type MarkdownFormatAction = "h2" | "bold" | "italic" | "quote" | "code" | "list";

const FORMAT_TEMPLATES: Record<MarkdownFormatAction, readonly [string, string, string]> = {
  h2: ["## ", "", "Section heading"],
  bold: ["**", "**", "bold text"],
  italic: ["*", "*", "italic text"],
  quote: ["> ", "", "quoted insight"],
  code: ["`", "`", "code"],
  list: ["- ", "", "list item"],
};

export function formatMarkdownSelection(
  value: string,
  start: number,
  end: number,
  action: MarkdownFormatAction,
): { nextValue: string; selStart: number; selEnd: number } {
  const [prefix, suffix, fallback] = FORMAT_TEMPLATES[action];
  const inner = value.slice(start, end) || fallback;
  const nextValue = value.slice(0, start) + prefix + inner + suffix + value.slice(end);
  const selStart = start + prefix.length;
  return { nextValue, selStart, selEnd: selStart + inner.length };
}
</script>

<script setup lang="ts">
import { Bold, Code, Heading2, Italic, List, Quote } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import { RICH_ARTICLE_THEMES, type RichArticleThemeId } from "../formatting/themes";
import { PUBLISH_ARTICLE_THEME_LABEL_KEYS } from "../publish-labels";

defineProps<{
  showThemePicker: boolean;
}>();

const themeId = defineModel<RichArticleThemeId>("themeId", { required: true });

const emit = defineEmits<{
  format: [action: MarkdownFormatAction];
}>();

const { t } = useI18n();

const formatButtons: ReadonlyArray<{
  action: MarkdownFormatAction;
  label: string;
  icon: typeof Heading2;
}> = [
  { action: "h2", label: "H2", icon: Heading2 },
  { action: "bold", label: "Bold", icon: Bold },
  { action: "italic", label: "Italic", icon: Italic },
  { action: "quote", label: "Quote", icon: Quote },
  { action: "code", label: "Code", icon: Code },
  { action: "list", label: "List", icon: List },
];
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-stroke-divider pb-2.5">
    <div class="flex items-center gap-0.5">
      <button
        v-for="btn in formatButtons"
        :key="btn.action"
        type="button"
        class="grid size-7 place-items-center rounded-md text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary active:bg-surface-control-pressed"
        :title="btn.label"
        :aria-label="btn.label"
        @click="emit('format', btn.action)"
      >
        <component :is="btn.icon" class="size-3.5" :stroke-width="1.7" />
      </button>
    </div>

    <div v-if="showThemePicker" class="flex items-center gap-3 overflow-x-auto">
      <button
        v-for="theme in RICH_ARTICLE_THEMES"
        :key="theme.id"
        type="button"
        class="relative pb-1 text-caption font-medium whitespace-nowrap transition-colors duration-150"
        :class="themeId === theme.id ? 'text-fg-primary' : 'text-fg-tertiary hover:text-fg-secondary'"
        @click="themeId = theme.id"
      >
        <span>{{ t(PUBLISH_ARTICLE_THEME_LABEL_KEYS[theme.id]) }}</span>
        <span
          v-if="themeId === theme.id"
          class="absolute inset-x-0 -bottom-2.5 h-0.5 rounded-full bg-fg-primary"
        />
      </button>
    </div>
  </div>
</template>
