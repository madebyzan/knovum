<script setup lang="ts">
import { Plus, X } from "@lucide/vue";
import { nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { useNodeInlineTags } from "./use-node-inline-tags";

const props = defineProps<{
  node: SpaceCanvasNode;
}>();

const { t } = useI18n();
const tagEditor = useNodeInlineTags(() => props.node);
const adding = shallowRef(false);
const inputRef = useTemplateRef<HTMLInputElement>("inputRef");

watch(
  () => props.node.id,
  () => {
    adding.value = false;
  },
);

async function openInput() {
  if (!tagEditor.canEdit.value) return;
  adding.value = true;
  await nextTick();
  inputRef.value?.focus();
}

function closeInput() {
  adding.value = false;
  tagEditor.draft.value = "";
}

async function commitDraft(value?: string) {
  const target = (value ?? tagEditor.draft.value).trim();
  if (!target) {
    closeInput();
    return;
  }
  const saved = await tagEditor.addTag(target);
  if (saved) adding.value = false;
}

function onInputBlur(event: FocusEvent) {
  const next = event.relatedTarget;
  if (next instanceof HTMLElement && next.dataset.tagSuggestion !== undefined) return;
  if (!tagEditor.draft.value.trim()) closeInput();
}
</script>

<template>
  <div
    data-reader-ignore-selection
    class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 select-none"
  >
    <div class="flex min-w-0 flex-wrap items-center gap-1.5">
      <span
        v-for="tag in tagEditor.tags.value"
        :key="tag"
        class="group inline-flex h-6 items-center gap-1 rounded-md bg-surface-control/75 px-2 text-caption-sm text-fg-secondary transition-colors duration-100 hover:bg-surface-control hover:text-fg-primary"
      >
        <span class="text-fg-tertiary/70">#</span>
        <span class="max-w-40 truncate">{{ tag }}</span>
        <button
          v-if="tagEditor.canEdit.value"
          type="button"
          class="-mr-0.5 grid size-3.5 place-items-center rounded-sm text-fg-tertiary opacity-0 transition-opacity duration-100 group-hover:opacity-100 hover:bg-surface-danger-subtle hover:text-fg-danger focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :aria-label="t('spaces.tags.remove', { tag })"
          @click="void tagEditor.removeTag(tag)"
        >
          <X class="size-2.5" :stroke-width="1.8" />
        </button>
      </span>

      <div v-if="adding" class="relative">
        <input
          ref="inputRef"
          v-model="tagEditor.draft.value"
          type="text"
          :disabled="!tagEditor.canEdit.value"
          :placeholder="t('spaces.tags.add')"
          :aria-label="t('spaces.tags.add')"
          class="h-6 w-28 rounded-md border border-dashed border-stroke-strong bg-surface-raised px-2 text-caption-sm text-fg-primary outline-none placeholder:text-fg-tertiary/70 focus:border-stroke-focus"
          @keydown.enter.prevent="void commitDraft()"
          @keydown.escape.prevent="closeInput"
          @blur="onInputBlur"
        />
        <div
          v-if="tagEditor.suggestions.value.length"
          class="absolute top-full left-0 z-30 mt-1 w-44 rounded-panel bg-surface-overlay p-1 shadow-popover ring-1 ring-stroke-default"
        >
          <button
            v-for="[suggestion, count] in tagEditor.suggestions.value"
            :key="suggestion"
            type="button"
            data-tag-suggestion
            class="flex h-7 w-full items-center justify-between rounded-md px-2 text-left text-caption-sm text-fg-primary hover:bg-surface-control-hover focus-visible:outline-2 focus-visible:outline-stroke-focus"
            @mousedown.prevent="void commitDraft(suggestion)"
          >
            <span class="truncate">{{ suggestion }}</span>
            <span class="text-caption-sm text-fg-tertiary tabular-nums">{{ count }}</span>
          </button>
        </div>
      </div>

      <button
        v-else-if="tagEditor.canEdit.value"
        type="button"
        class="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-dashed border-stroke-default px-2 text-caption-sm text-fg-tertiary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
        @click="void openInput()"
      >
        <Plus class="size-2.5 shrink-0" :stroke-width="1.8" />
        <span>{{ t("spaces.tags.add") }}</span>
      </button>
    </div>

    <div v-if="$slots.trailing" class="flex shrink-0 items-center">
      <slot name="trailing" />
    </div>
  </div>
</template>
