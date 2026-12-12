<script setup lang="ts">
import { Plus, X } from "@lucide/vue";
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { POPOVER_SURFACE_CLASSES } from "../../../../shared/ui/ui-classes";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { useNodeInlineTags } from "../../reading/presentation/use-node-inline-tags";

const props = defineProps<{
  node: SpaceCanvasNode;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  enterBody: [];
  focusTitle: [];
}>();

const { t } = useI18n();
const tagEditor = useNodeInlineTags(() => props.node);
const inputRef = useTemplateRef<HTMLInputElement>("inputRef");
const focused = shallowRef(false);
const activeIndex = shallowRef(0);

const TAG_ACCENT_VARS = [
  "var(--color-content-purple)",
  "var(--color-content-blue)",
  "var(--color-content-green)",
  "var(--color-content-amber)",
  "var(--color-content-pink)",
  "var(--color-content-teal)",
  "var(--color-content-cyan)",
] as const;

function tagAccentColor(tag: string): string {
  let hash = 0;
  for (let i = 0; i < tag.length; i += 1) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  }
  return TAG_ACCENT_VARS[hash % TAG_ACCENT_VARS.length]!;
}

const trimmedDraft = computed(() => tagEditor.draft.value.trim().replace(/^#+/u, ""));
const canCreateNew = computed(() => {
  const candidate = trimmedDraft.value;
  if (!candidate) return false;
  const lower = candidate.toLowerCase();
  const alreadyOnNode = tagEditor.tags.value.some((tag) => tag.toLowerCase() === lower);
  const inSuggestions = tagEditor.suggestions.value.some(([tag]) => tag.toLowerCase() === lower);
  return !alreadyOnNode && !inSuggestions;
});

const dropdownItems = computed(() => {
  const items: { readonly label: string; readonly count?: number; readonly isNew?: boolean }[] =
    tagEditor.suggestions.value.map(([label, count]) => ({ label, count }));
  if (canCreateNew.value) items.push({ label: trimmedDraft.value, isNew: true });
  return items;
});

const showDropdown = computed(
  () => focused.value && !props.disabled && tagEditor.canEdit.value && dropdownItems.value.length > 0,
);

watch(
  () => props.node.id,
  () => {
    focused.value = false;
    activeIndex.value = 0;
  },
);

watch(dropdownItems, (items) => {
  if (activeIndex.value >= items.length) activeIndex.value = 0;
});

async function commitTag(raw?: string) {
  const value = (raw ?? trimmedDraft.value).trim().replace(/^#+/u, "");
  if (!value) return;
  await tagEditor.addTag(value);
  activeIndex.value = 0;
  inputRef.value?.focus();
}

function handleKeydown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    if (showDropdown.value) {
      activeIndex.value = (activeIndex.value + 1) % dropdownItems.value.length;
    } else {
      emit("enterBody");
    }
    return;
  }
  if (event.key === "ArrowUp") {
    if (showDropdown.value) {
      event.preventDefault();
      const len = dropdownItems.value.length;
      activeIndex.value = (activeIndex.value - 1 + len) % len;
      return;
    }
    if (!tagEditor.draft.value) {
      event.preventDefault();
      emit("focusTitle");
    }
    return;
  }
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    const picked = showDropdown.value ? dropdownItems.value[activeIndex.value]?.label : undefined;
    const value = picked ?? trimmedDraft.value;
    if (value) void commitTag(value);
    else if (event.key === "Enter") emit("enterBody");
    return;
  }
  if (event.key === "Backspace" && !tagEditor.draft.value && tagEditor.tags.value.length > 0) {
    const last = tagEditor.tags.value[tagEditor.tags.value.length - 1];
    if (last) void tagEditor.removeTag(last);
    return;
  }
  if (event.key === "Escape") {
    focused.value = false;
    inputRef.value?.blur();
  }
}

function handleBlur(event: FocusEvent) {
  const next = event.relatedTarget;
  if (next instanceof HTMLElement && next.dataset.tagOption !== undefined) return;
  focused.value = false;
}

defineExpose({
  focus: () => inputRef.value?.focus(),
});
</script>

<template>
  <div
    v-if="!disabled || tagEditor.tags.value.length > 0"
    data-testid="editor-tag-bar"
    class="relative mt-2 flex flex-wrap items-center gap-1.5"
  >
    <span
      v-for="tag in tagEditor.tags.value"
      :key="tag"
      class="group inline-flex h-6.5 items-center gap-1 rounded-md bg-surface-control/75 px-2 text-caption text-fg-secondary transition-colors duration-100 hover:bg-surface-control hover:text-fg-primary"
    >
      <span class="font-semibold" :style="{ color: tagAccentColor(tag) }">#</span>
      <span class="max-w-44 truncate">{{ tag }}</span>
      <button
        v-if="!disabled && tagEditor.canEdit.value"
        type="button"
        class="-mr-0.5 grid size-3.5 place-items-center rounded-sm text-fg-tertiary opacity-65 transition-opacity duration-100 hover:bg-surface-danger-subtle hover:text-fg-danger hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :aria-label="t('spaces.tags.remove', { tag })"
        @click="void tagEditor.removeTag(tag)"
      >
        <X class="size-2.5" :stroke-width="1.8" />
      </button>
    </span>

    <div v-if="!disabled && tagEditor.canEdit.value" class="relative min-w-36 flex-1">
      <input
        ref="inputRef"
        v-model="tagEditor.draft.value"
        type="text"
        :disabled="tagEditor.saving.value"
        :placeholder="tagEditor.tags.value.length ? t('spaces.tags.addAnother') : t('spaces.tags.addPlaceholder')"
        :aria-label="t('spaces.tags.add')"
        class="h-6.5 w-full bg-transparent px-1 text-caption text-fg-primary outline-none placeholder:text-fg-tertiary/65"
        @focus="focused = true"
        @blur="handleBlur"
        @keydown="handleKeydown"
      />
      <div
        v-if="showDropdown"
        role="listbox"
        :aria-label="t('spaces.tags.topTags')"
        :class="[POPOVER_SURFACE_CLASSES, 'absolute top-full left-0 z-40 mt-1.5 max-h-60 w-72 overflow-y-auto p-1.5']"
      >
        <div class="px-2 py-1 text-caption-sm font-semibold text-fg-tertiary">
          {{ t("spaces.tags.topTags") }}
        </div>
        <button
          v-for="(item, index) in dropdownItems"
          :key="`${item.isNew ? 'new:' : ''}${item.label}`"
          type="button"
          role="option"
          data-tag-option
          :aria-selected="index === activeIndex"
          :data-highlighted="index === activeIndex ? 'true' : undefined"
          class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-label text-fg-primary transition-colors duration-100 outline-none data-[highlighted=true]:bg-surface-control-hover"
          @mouseenter="activeIndex = index"
          @mousedown.prevent="void commitTag(item.label)"
        >
          <Plus v-if="item.isNew" class="size-3.5 shrink-0 text-fg-accent" :stroke-width="1.8" />
          <span v-else class="font-semibold" :style="{ color: tagAccentColor(item.label) }">#</span>
          <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
          <span v-if="item.count !== undefined" class="text-caption-sm text-fg-tertiary tabular-nums">
            {{ item.count }}
          </span>
        </button>
      </div>
    </div>
  </div>
</template>
