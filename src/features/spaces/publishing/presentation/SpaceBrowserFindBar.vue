<script setup lang="ts">
import { ChevronDown, ChevronUp, Search, X } from "@lucide/vue";
import { watchDebounced } from "@vueuse/core";
import { nextTick, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../shared/ui/UiIconButton.vue";

const emit = defineEmits<{
  find: [query: string, forward: boolean];
  close: [];
}>();

const { t } = useI18n();
const query = ref("");
const inputRef = useTemplateRef<HTMLInputElement>("inputRef");
let hasSearched = false;

function triggerFind(forward: boolean) {
  const trimmed = query.value.trim();
  if (!trimmed) return;
  hasSearched = true;
  emit("find", trimmed, forward);
}

watchDebounced(
  query,
  (raw) => {
    const trimmed = raw.trim();
    if (trimmed) {
      hasSearched = true;
      emit("find", trimmed, true);
    } else if (hasSearched) {
      hasSearched = false;
      emit("find", "", true);
    }
  },
  { debounce: 180 },
);

function clearQuery() {
  query.value = "";
  if (hasSearched) {
    hasSearched = false;
    emit("find", "", true);
  }
  inputRef.value?.focus();
}

function handleKeyDown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "Enter") {
    event.preventDefault();
    triggerFind(!event.shiftKey);
  } else if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
  }
}

function focusInput() {
  inputRef.value?.focus();
  inputRef.value?.select();
}

onMounted(() => {
  void nextTick(focusInput);
});

defineExpose({ focusInput });
</script>

<template>
  <div
    class="flex h-9 shrink-0 items-center gap-1.5 border-b border-stroke-divider bg-surface-panel/95 px-2.5 select-none"
  >
    <div
      class="flex h-6.5 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-stroke-default bg-surface-raised px-2 transition-colors focus-within:border-stroke-focus"
    >
      <Search class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.75" />
      <input
        ref="inputRef"
        v-model="query"
        type="text"
        autocomplete="off"
        spellcheck="false"
        :placeholder="t('spaces.publishing.browser.findPlaceholder')"
        class="min-w-0 flex-1 bg-transparent text-caption text-fg-primary outline-none placeholder:text-fg-tertiary"
        @keydown="handleKeyDown"
      />
      <button
        v-if="query"
        type="button"
        class="grid size-4 shrink-0 place-items-center rounded text-fg-tertiary transition-colors hover:bg-surface-control hover:text-fg-primary"
        :aria-label="t('common.clearSearch')"
        @mousedown.prevent
        @click="clearQuery"
      >
        <X class="size-3" :stroke-width="1.75" />
      </button>
    </div>

    <div class="flex shrink-0 items-center gap-0.5 rounded-md bg-surface-control/55 p-0.5">
      <UiIconButton
        size="sm"
        class="size-6"
        :label="t('spaces.publishing.browser.findPrevious')"
        shortcut="Shift+Enter"
        tooltip-side="top"
        :disabled="!query.trim()"
        @click="triggerFind(false)"
      >
        <ChevronUp class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        class="size-6"
        :label="t('spaces.publishing.browser.findNext')"
        shortcut="Enter"
        tooltip-side="top"
        :disabled="!query.trim()"
        @click="triggerFind(true)"
      >
        <ChevronDown class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </div>

    <UiIconButton size="sm" :label="t('common.close')" @click="emit('close')">
      <X class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
  </div>
</template>
