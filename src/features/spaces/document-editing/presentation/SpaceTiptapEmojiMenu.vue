<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import { POPOVER_SURFACE_CLASSES } from "../../../../shared/ui/ui-classes";
import type { EmojiSuggestionController } from "../tiptap-emoji-suggestion";
import { useSuggestionMenuPosition } from "./use-suggestion-menu";

const props = defineProps<{ controller: EmojiSuggestionController }>();
const { t } = useI18n();
const listRef = useTemplateRef<HTMLElement>("listRef");
const state = computed(() => props.controller.state.value);
const { positionStyle, handleItemPointerMove } = useSuggestionMenuPosition({
  listRef,
  open: () => state.value.open,
  itemCount: () => state.value.items.length,
  selectedIndex: () => state.value.selectedIndex,
  rect: () => state.value.rect,
  refreshPosition: () => props.controller.refreshPosition(),
  onSelectIndex: (index) => props.controller.selectIndex(index),
  widthPx: 288,
  maxHeightPx: 280,
  fallbackHeightPx: 240,
  indexAttribute: "data-emoji-index",
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="state.open && positionStyle"
      ref="listRef"
      data-testid="tiptap-emoji-menu"
      role="listbox"
      :aria-label="t('spaces.richtext.emoji.title')"
      :style="positionStyle"
      :class="[POPOVER_SURFACE_CLASSES, 'fixed z-50 max-h-70 w-72 overflow-y-auto p-1.5 select-none']"
      @mousedown.prevent
    >
      <template v-if="state.items.length">
        <button
          v-for="(item, index) in state.items"
          :key="item.shortcode"
          type="button"
          role="option"
          :aria-selected="index === state.selectedIndex"
          :data-emoji-index="index"
          :data-highlighted="index === state.selectedIndex ? 'true' : undefined"
          class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors duration-100 ease-standard outline-none data-[highlighted=true]:bg-surface-control-hover"
          @pointermove="handleItemPointerMove($event, index)"
          @click="controller.insertItem(item)"
        >
          <span class="grid size-6 shrink-0 place-items-center text-base leading-none">{{ item.emoji }}</span>
          <span class="min-w-0 flex-1 truncate font-mono text-caption text-fg-primary">
            :{{ item.shortcode }}:
          </span>
        </button>
      </template>
      <p v-else class="px-2.5 py-4 text-center text-caption text-fg-tertiary">
        {{ t("spaces.richtext.emoji.empty") }}
      </p>
    </div>
  </Teleport>
</template>
