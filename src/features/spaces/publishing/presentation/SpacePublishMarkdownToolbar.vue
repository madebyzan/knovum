<script setup lang="ts">
import {
  Bold,
  Check,
  ChevronDown,
  Code2,
  Heading2,
  Italic,
  List,
  Quote,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import UiPopover from "../../../../shared/ui/UiPopover.vue";
import type { RichArticleThemeId } from "../formatting/themes";

const props = defineProps<{
  textareaEl: HTMLTextAreaElement | null;
  modelValue: string;
  showThemes: boolean;
  themeId: RichArticleThemeId;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
  "update:themeId": [themeId: RichArticleThemeId];
}>();

const { t } = useI18n();
const themePopoverOpen = ref(false);

interface ThemeOption {
  id: RichArticleThemeId;
  labelKey: string;
  hintKey: string;
  swatch: string;
}

const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: "editorial-minimal",
    labelKey: "spaces.publishing.themes.editorialClean",
    hintKey: "spaces.publishing.themes.editorialCleanHint",
    swatch: "#2563EB",
  },
  {
    id: "tech-indigo",
    labelKey: "spaces.publishing.themes.techIndigo",
    hintKey: "spaces.publishing.themes.techIndigoHint",
    swatch: "#4F46E5",
  },
  {
    id: "warm-paper",
    labelKey: "spaces.publishing.themes.warmPaper",
    hintKey: "spaces.publishing.themes.warmPaperHint",
    swatch: "#B45309",
  },
  {
    id: "graphite-mono",
    labelKey: "spaces.publishing.themes.graphiteMono",
    hintKey: "spaces.publishing.themes.graphiteMonoHint",
    swatch: "#18181B",
  },
];

const activeTheme = computed(
  () => THEME_OPTIONS.find((item) => item.id === props.themeId) ?? THEME_OPTIONS[0],
);

function applyFormat(prefix: string, suffix: string, fallbackKey: string) {
  const el = props.textareaEl;
  const fallback = t(fallbackKey);
  if (!el) {
    emit("update:modelValue", `${props.modelValue}${prefix}${fallback}${suffix}`);
    return;
  }
  const start = el.selectionStart ?? props.modelValue.length;
  const end = el.selectionEnd ?? start;
  const selected = props.modelValue.slice(start, end) || fallback;
  const next = `${props.modelValue.slice(0, start)}${prefix}${selected}${suffix}${props.modelValue.slice(end)}`;
  emit("update:modelValue", next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
  });
}

function selectTheme(id: RichArticleThemeId) {
  emit("update:themeId", id);
  themePopoverOpen.value = false;
}

const formatActions = computed(() => [
  {
    id: "h2",
    icon: Heading2,
    title: t("spaces.publishing.composer.format.heading"),
    run: () => applyFormat("\n## ", "\n", "spaces.publishing.composer.format.headingPlaceholder"),
  },
  {
    id: "bold",
    icon: Bold,
    title: t("spaces.publishing.composer.format.bold"),
    run: () => applyFormat("**", "**", "spaces.publishing.composer.format.boldPlaceholder"),
  },
  {
    id: "italic",
    icon: Italic,
    title: t("spaces.publishing.composer.format.italic"),
    run: () => applyFormat("*", "*", "spaces.publishing.composer.format.italicPlaceholder"),
  },
  {
    id: "quote",
    icon: Quote,
    title: t("spaces.publishing.composer.format.quote"),
    run: () => applyFormat("\n> ", "\n", "spaces.publishing.composer.format.quotePlaceholder"),
  },
  {
    id: "code",
    icon: Code2,
    title: t("spaces.publishing.composer.format.code"),
    run: () => applyFormat("\n```\n", "\n```\n", "spaces.publishing.composer.format.codePlaceholder"),
  },
  {
    id: "list",
    icon: List,
    title: t("spaces.publishing.composer.format.list"),
    run: () => applyFormat("\n- ", "", "spaces.publishing.composer.format.listPlaceholder"),
  },
]);
</script>

<template>
  <div class="flex flex-nowrap items-center justify-between gap-2 border-b border-stroke-divider pb-2">
    <div class="flex shrink-0 items-center gap-0.5">
      <button
        v-for="action in formatActions"
        :key="action.id"
        type="button"
        class="grid size-7 place-items-center rounded-md text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
        :title="action.title"
        :aria-label="action.title"
        @click="action.run()"
      >
        <component :is="action.icon" class="size-3.5" :stroke-width="1.65" />
      </button>
    </div>

    <UiPopover v-if="showThemes" v-model:open="themePopoverOpen" align="end" class="w-56 p-1.5">
      <template #trigger>
        <button
          type="button"
          class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-surface-control px-2.5 text-caption text-fg-primary transition-colors duration-120 hover:bg-surface-control-hover"
          :title="t('spaces.publishing.themes.label')"
        >
          <span
            class="size-2 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/20"
            :style="{ backgroundColor: activeTheme?.swatch }"
          />
          <span class="font-medium">{{ activeTheme ? t(activeTheme.labelKey) : '' }}</span>
          <ChevronDown class="size-3 text-fg-tertiary" :stroke-width="1.8" />
        </button>
      </template>

      <div class="space-y-0.5">
        <p class="px-2 pt-1 pb-1.5 text-caption-sm font-medium text-fg-tertiary">
          {{ t("spaces.publishing.themes.label") }}
        </p>
        <button
          v-for="theme in THEME_OPTIONS"
          :key="theme.id"
          type="button"
          class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors duration-120 hover:bg-surface-control-hover"
          :class="theme.id === themeId ? 'bg-surface-selected/65' : ''"
          @click="selectTheme(theme.id)"
        >
          <span
            class="size-3 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/20"
            :style="{ backgroundColor: theme.swatch }"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate text-caption font-medium text-fg-primary">{{ t(theme.labelKey) }}</p>
            <p class="truncate text-caption-sm text-fg-tertiary">{{ t(theme.hintKey) }}</p>
          </div>
          <Check
            v-if="theme.id === themeId"
            class="size-3.5 shrink-0 text-fg-accent"
            :stroke-width="2"
          />
        </button>
      </div>
    </UiPopover>
  </div>
</template>
