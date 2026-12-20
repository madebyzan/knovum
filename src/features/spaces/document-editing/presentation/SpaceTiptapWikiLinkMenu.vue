<script setup lang="ts">
import { FilePlus2 } from "@lucide/vue";
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import { POPOVER_SURFACE_CLASSES } from "../../../../shared/ui/ui-classes";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { WikiLinkSuggestionController } from "../tiptap-wikilink-suggestion";
import type { WikiLinkSuggestionItem } from "../wikilink-suggestion-options";
import { useSuggestionMenuPosition } from "./use-suggestion-menu";

const props = defineProps<{ controller: WikiLinkSuggestionController }>();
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
  widthPx: 320,
  maxHeightPx: 320,
  fallbackHeightPx: 240,
  indexAttribute: "data-wikilink-index",
});

const nodeItems = computed(() =>
  state.value.items
    .map((item, index) => ({ item, index }))
    .filter(
      (entry): entry is { item: Extract<WikiLinkSuggestionItem, { kind: "node" }>; index: number } =>
        entry.item.kind === "node",
    ),
);

const createItem = computed(() =>
  state.value.items
    .map((item, index) => ({ item, index }))
    .find(
      (entry): entry is { item: Extract<WikiLinkSuggestionItem, { kind: "create" }>; index: number } =>
        entry.item.kind === "create",
    ),
);
</script>

<template>
  <Teleport to="body">
    <div
      v-if="state.open && positionStyle"
      ref="listRef"
      data-testid="tiptap-wikilink-menu"
      role="listbox"
      :aria-label="t('spaces.richtext.wikilink.menu.title')"
      :style="positionStyle"
      :class="[POPOVER_SURFACE_CLASSES, 'fixed z-50 max-h-80 w-80 overflow-y-auto p-1.5 select-none']"
      @mousedown.prevent
    >
      <template v-if="state.items.length">
        <div v-if="nodeItems.length">
          <div
            class="flex items-center justify-between px-2 py-1 text-caption-sm font-medium text-fg-tertiary"
          >
            <span>{{ t("spaces.richtext.wikilink.menu.nodes") }}</span>
            <span v-if="state.alias" class="truncate pl-2 font-normal text-fg-secondary">
              {{ t("spaces.richtext.wikilink.menu.aliasHint", { alias: state.alias }) }}
            </span>
          </div>
          <button
            v-for="{ item, index } in nodeItems"
            :key="item.id"
            type="button"
            role="option"
            :aria-selected="index === state.selectedIndex"
            :data-wikilink-index="index"
            :data-highlighted="index === state.selectedIndex ? 'true' : undefined"
            class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors duration-100 ease-standard outline-none data-[highlighted=true]:bg-surface-control-hover"
            @pointermove="handleItemPointerMove($event, index)"
            @click="controller.executeItem(item)"
          >
            <span
              class="grid size-7 shrink-0 place-items-center rounded-md border border-stroke-default bg-surface-raised"
            >
              <component
                :is="nodeIcon(item.nodeKind)"
                class="size-3.5 text-fg-secondary"
                :stroke-width="1.6"
              />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-label font-medium text-fg-primary">{{ item.title }}</span>
              <span class="block truncate text-caption-sm text-fg-tertiary">
                {{ t(`spaces.nodeTypes.${item.nodeKind}`) }}
              </span>
            </span>
          </button>
        </div>
        <div
          v-if="createItem"
          :class="nodeItems.length > 0 && 'mt-1.5 border-t border-stroke-divider pt-1.5'"
        >
          <button
            type="button"
            role="option"
            :aria-selected="createItem.index === state.selectedIndex"
            :data-wikilink-index="createItem.index"
            :data-highlighted="createItem.index === state.selectedIndex ? 'true' : undefined"
            class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors duration-100 ease-standard outline-none data-[highlighted=true]:bg-surface-control-hover"
            @pointermove="handleItemPointerMove($event, createItem.index)"
            @click="controller.executeItem(createItem.item)"
          >
            <span
              class="grid size-7 shrink-0 place-items-center rounded-md border border-stroke-default bg-surface-raised"
            >
              <FilePlus2 class="size-3.5 text-fg-accent" :stroke-width="1.6" />
            </span>
            <span class="min-w-0 flex-1 truncate text-label text-fg-primary">
              {{ t("spaces.richtext.wikilink.menu.createAndLink", { title: createItem.item.targetTitle }) }}
            </span>
          </button>
        </div>
      </template>
      <p v-else class="px-2.5 py-4 text-center text-caption text-fg-tertiary">
        {{ t("spaces.richtext.wikilink.menu.empty") }}
      </p>
    </div>
  </Teleport>
</template>
