<script setup lang="ts">
import { Bold, Code2, Heading2, Italic, List, Quote } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{
  textareaEl: HTMLTextAreaElement | null;
  modelValue: string;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

const { t } = useI18n();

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
    run: () => applyFormat("\n```ts\n", "\n```\n", "spaces.publishing.composer.format.codePlaceholder"),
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
  <div class="flex flex-nowrap items-center gap-0.5 border-b border-stroke-divider pb-2">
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
</template>
