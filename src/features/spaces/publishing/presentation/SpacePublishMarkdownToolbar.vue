<script setup lang="ts">
import { Bold, Code2, Heading2, Highlighter, Link2, Quote } from "@lucide/vue";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import {
  applySlashCommand,
  detectSlashCommand,
  filterSlashCommands,
  type MarkdownEditResult,
  type SlashCommandId,
  type SlashTriggerMatch,
  toggleInlineWrap,
  toggleLinePrefix,
} from "../formatting/markdown-commands";

const props = defineProps<{
  textareaEl: HTMLTextAreaElement | null;
  modelValue: string;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

const { t } = useI18n();
const hasSelection = ref(false);
const slashMatch = ref<SlashTriggerMatch | null>(null);
const slashIndex = ref(0);
let blurTimer: ReturnType<typeof setTimeout> | undefined;

const filteredCommands = computed(() =>
  slashMatch.value ? filterSlashCommands(slashMatch.value.query, (key) => t(key)) : [],
);

function commitEdit(result: MarkdownEditResult) {
  emit("update:modelValue", result.nextValue);
  slashMatch.value = null;
  requestAnimationFrame(() => {
    const el = props.textareaEl;
    if (!el) return;
    el.focus();
    el.setSelectionRange(result.selectionStart, result.selectionEnd);
    syncEditorState();
  });
}

function runInline(open: string, close: string, placeholder = "") {
  const el = props.textareaEl;
  if (!el) return;
  commitEdit(
    toggleInlineWrap(
      props.modelValue,
      { start: el.selectionStart, end: el.selectionEnd },
      { open, close, placeholder },
    ),
  );
}

function runLinePrefix(prefix: string) {
  const el = props.textareaEl;
  if (!el) return;
  commitEdit(toggleLinePrefix(props.modelValue, el.selectionStart, el.selectionEnd, prefix));
}

function runSlashCommand(id: SlashCommandId) {
  if (!slashMatch.value) return;
  commitEdit(applySlashCommand(props.modelValue, slashMatch.value, id));
}

function syncEditorState() {
  const el = props.textareaEl;
  if (!el || document.activeElement !== el) {
    hasSelection.value = false;
    slashMatch.value = null;
    return;
  }
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  hasSelection.value = end > start;
  if (hasSelection.value) {
    slashMatch.value = null;
    return;
  }
  const detected = detectSlashCommand(el.value, end);
  slashMatch.value = detected;
  if (detected && slashIndex.value >= filterSlashCommands(detected.query, (key) => t(key)).length) {
    slashIndex.value = 0;
  }
}

function tryHandleFormatShortcut(event: KeyboardEvent): boolean {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return false;
  const key = event.key.toLowerCase();
  const map: Record<string, [string, string, string]> = {
    b: ["**", "**", t("spaces.publishing.composer.format.boldPlaceholder")],
    e: ["`", "`", t("spaces.publishing.composer.format.codePlaceholder")],
    k: ["[", "](https://)", t("spaces.publishing.composer.format.linkPlaceholder")],
  };
  const spec =
    key === "h" && event.shiftKey
      ? (["==", "==", t("spaces.publishing.composer.format.highlightPlaceholder")] as const)
      : map[key];
  if (!spec) return false;
  event.preventDefault();
  runInline(spec[0], spec[1], spec[2]);
  return true;
}

function handleKeydown(event: KeyboardEvent) {
  if (tryHandleFormatShortcut(event)) return;
  if (!slashMatch.value || filteredCommands.value.length === 0) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const delta = event.key === "ArrowDown" ? 1 : -1;
    slashIndex.value =
      (slashIndex.value + delta + filteredCommands.value.length) % filteredCommands.value.length;
  } else if (event.key === "Enter") {
    event.preventDefault();
    const chosen = filteredCommands.value[slashIndex.value];
    if (chosen) runSlashCommand(chosen.id);
  } else if (event.key === "Escape") {
    event.preventDefault();
    slashMatch.value = null;
  }
}

function handleBlur() {
  if (blurTimer !== undefined) clearTimeout(blurTimer);
  blurTimer = globalThis.setTimeout(() => {
    blurTimer = undefined;
    hasSelection.value = false;
    slashMatch.value = null;
  }, 120);
}

let boundEl: HTMLTextAreaElement | null = null;
function unbind() {
  if (blurTimer !== undefined) {
    clearTimeout(blurTimer);
    blurTimer = undefined;
  }
  if (!boundEl) return;
  boundEl.removeEventListener("keyup", syncEditorState);
  boundEl.removeEventListener("mouseup", syncEditorState);
  boundEl.removeEventListener("select", syncEditorState);
  boundEl.removeEventListener("input", syncEditorState);
  boundEl.removeEventListener("keydown", handleKeydown);
  boundEl.removeEventListener("blur", handleBlur);
  boundEl = null;
}

watch(
  () => props.textareaEl,
  (el) => {
    unbind();
    if (!el) return;
    boundEl = el;
    el.addEventListener("keyup", syncEditorState);
    el.addEventListener("mouseup", syncEditorState);
    el.addEventListener("select", syncEditorState);
    el.addEventListener("input", syncEditorState);
    el.addEventListener("keydown", handleKeydown);
    el.addEventListener("blur", handleBlur);
  },
  { immediate: true },
);

onBeforeUnmount(unbind);

const selectionActions = computed(() => [
  {
    id: "bold",
    icon: Bold,
    label: t("spaces.publishing.composer.format.bold"),
    shortcut: "$mod+B",
    run: () => runInline("**", "**"),
  },
  {
    id: "mark",
    icon: Highlighter,
    label: t("spaces.publishing.composer.format.highlight"),
    shortcut: "$mod+Shift+H",
    run: () => runInline("==", "=="),
  },
  {
    id: "code",
    icon: Code2,
    label: t("spaces.publishing.composer.format.inlineCode"),
    shortcut: "$mod+E",
    run: () => runInline("`", "`"),
  },
  {
    id: "link",
    icon: Link2,
    label: t("spaces.publishing.composer.format.link"),
    shortcut: "$mod+K",
    run: () => runInline("[", "](https://)"),
  },
  {
    id: "h2",
    icon: Heading2,
    label: t("spaces.publishing.composer.format.toggleHeading2"),
    shortcut: undefined,
    run: () => runLinePrefix("## "),
  },
  {
    id: "quote",
    icon: Quote,
    label: t("spaces.publishing.composer.format.toggleQuote"),
    shortcut: undefined,
    run: () => runLinePrefix("> "),
  },
]);
</script>

<template>
  <Transition name="float-bar">
    <div
      v-if="hasSelection"
      class="absolute -top-10 right-0 z-20 inline-flex items-center gap-0.5 rounded-lg border border-stroke-divider material-overlay p-1 shadow-panel"
    >
      <UiTooltip
        v-for="action in selectionActions"
        :key="action.id"
        :text="action.label"
        :shortcut="action.shortcut"
        side="top"
      >
        <button
          type="button"
          class="grid size-7 place-items-center rounded-md text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
          :aria-label="action.label"
          @mousedown.prevent="action.run()"
        >
          <component :is="action.icon" class="size-3.5" :stroke-width="1.75" />
        </button>
      </UiTooltip>
    </div>
  </Transition>

  <Transition name="float-bar">
    <div
      v-if="slashMatch && filteredCommands.length > 0"
      class="absolute top-0 left-0 z-30 w-60 overflow-hidden rounded-xl border border-stroke-divider material-overlay p-1.5 shadow-panel"
    >
      <p class="px-2 py-1 text-caption-sm font-medium text-fg-tertiary">
        {{ t("spaces.publishing.composer.insertBlock") }}
      </p>
      <div class="max-h-60 space-y-0.5 overflow-y-auto">
        <button
          v-for="(cmd, idx) in filteredCommands"
          :key="cmd.id"
          type="button"
          class="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-caption transition-colors duration-100"
          :class="
            idx === slashIndex
              ? 'bg-surface-selected/70 font-medium text-fg-primary'
              : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
          "
          @mouseenter="slashIndex = idx"
          @mousedown.prevent="runSlashCommand(cmd.id)"
        >
          <span>{{ t(cmd.labelKey) }}</span>
          <span class="font-mono text-caption-sm text-fg-tertiary">{{ cmd.syntax }}</span>
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.float-bar-enter-active,
.float-bar-leave-active {
  transition:
    opacity 120ms var(--ease-standard),
    transform 120ms var(--ease-standard);
}
.float-bar-enter-from,
.float-bar-leave-to {
  opacity: 0;
  transform: translateY(3px);
}
</style>
