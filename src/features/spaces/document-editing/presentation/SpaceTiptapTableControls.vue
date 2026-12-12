<script setup lang="ts">
import { Grip, MoreHorizontal, MoreVertical, Plus } from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { useI18n } from "vue-i18n";

import SpaceTiptapTableHandleMenu from "./SpaceTiptapTableHandleMenu.vue";
import { useSpaceTiptapTableControls } from "./use-space-tiptap-table-controls";

const props = defineProps<{
  editor: Editor;
  proseHost: HTMLElement | null;
}>();

const { t } = useI18n();
const controls = useSpaceTiptapTableControls(
  () => props.editor,
  () => props.proseHost,
);

function handleRowClick(event: MouseEvent) {
  const el = event.currentTarget as HTMLElement | null;
  if (el) controls.openRowMenu(el.getBoundingClientRect());
}

function handleColClick(event: MouseEvent) {
  const el = event.currentTarget as HTMLElement | null;
  if (el) controls.openColMenu(el.getBoundingClientRect());
}

function handleCellsClick(event: MouseEvent) {
  const el = event.currentTarget as HTMLElement | null;
  if (el) controls.openCellsMenu(el.getBoundingClientRect());
}
</script>

<template>
  <template v-if="controls.geometry.value">
    <button
      v-if="controls.geometry.value.row"
      type="button"
      data-table-control
      data-testid="table-row-handle"
      :aria-label="t('spaces.richtext.table.rowActions')"
      :title="t('spaces.richtext.table.rowActions')"
      :style="{
        left: `${controls.geometry.value.tableRect.left - 18}px`,
        top: `${controls.geometry.value.row.top + Math.max(2, (controls.geometry.value.row.height - 28) / 2)}px`,
      }"
      class="absolute z-30 flex h-7 w-3.5 items-center justify-center rounded-full border transition-colors duration-100"
      :class="
        controls.menu.value?.kind === 'row'
          ? 'border-fg-accent bg-fg-accent text-white shadow-sm'
          : 'border-stroke-default bg-surface-raised text-fg-tertiary hover:border-fg-accent hover:bg-fg-accent hover:text-white'
      "
      @mouseenter="controls.cancelHide"
      @mousedown.prevent
      @click="handleRowClick"
    >
      <MoreVertical class="size-3" :stroke-width="2" />
    </button>

    <button
      v-if="controls.geometry.value.col"
      type="button"
      data-table-control
      data-testid="table-col-handle"
      :aria-label="t('spaces.richtext.table.columnActions')"
      :title="t('spaces.richtext.table.columnActions')"
      :style="{
        left: `${controls.geometry.value.col.left + Math.max(2, (controls.geometry.value.col.width - 36) / 2)}px`,
        top: `${controls.geometry.value.tableRect.top - 16}px`,
      }"
      class="absolute z-30 flex h-3.5 w-9 items-center justify-center rounded-full border transition-colors duration-100"
      :class="
        controls.menu.value?.kind === 'col'
          ? 'border-fg-accent bg-fg-accent text-white shadow-sm'
          : 'border-stroke-default bg-surface-raised text-fg-tertiary hover:border-fg-accent hover:bg-fg-accent hover:text-white'
      "
      @mouseenter="controls.cancelHide"
      @mousedown.prevent
      @click="handleColClick"
    >
      <MoreHorizontal class="size-3" :stroke-width="2" />
    </button>

    <button
      v-if="controls.geometry.value.cellSelection"
      type="button"
      data-table-control
      data-testid="table-cells-handle"
      :aria-label="t('spaces.richtext.table.cellActions')"
      :title="t('spaces.richtext.table.cellActions')"
      :style="{
        left: `${controls.geometry.value.cellSelection.right - 10}px`,
        top: `${controls.geometry.value.cellSelection.centerY - 10}px`,
      }"
      class="absolute z-30 grid size-5 place-items-center rounded-full bg-fg-accent text-white shadow-sm transition-transform duration-100 hover:scale-110"
      @mouseenter="controls.cancelHide"
      @mousedown.prevent
      @click="handleCellsClick"
    >
      <Grip class="size-3" :stroke-width="2.1" />
    </button>

    <button
      type="button"
      data-table-control
      data-testid="table-edge-add-row"
      :aria-label="t('spaces.richtext.table.addRow')"
      :title="t('spaces.richtext.table.addRow')"
      :style="{
        left: `${controls.geometry.value.tableRect.left}px`,
        top: `${controls.geometry.value.tableRect.top + controls.geometry.value.tableRect.height + 4}px`,
        width: `${controls.geometry.value.tableRect.width}px`,
      }"
      class="absolute z-20 flex h-4.5 items-center justify-center rounded-md bg-surface-muted/85 text-fg-tertiary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
      @mouseenter="controls.cancelHide"
      @mousedown.prevent
      @click="controls.appendRow"
    >
      <Plus class="size-3" :stroke-width="1.8" />
    </button>

    <button
      type="button"
      data-table-control
      data-testid="table-edge-add-column"
      :aria-label="t('spaces.richtext.table.addColumn')"
      :title="t('spaces.richtext.table.addColumn')"
      :style="{
        left: `${controls.geometry.value.tableRect.left + controls.geometry.value.tableRect.width + 4}px`,
        top: `${controls.geometry.value.tableRect.top}px`,
        height: `${controls.geometry.value.tableRect.height}px`,
      }"
      class="absolute z-20 flex w-4.5 items-center justify-center rounded-md bg-surface-muted/85 text-fg-tertiary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
      @mouseenter="controls.cancelHide"
      @mousedown.prevent
      @click="controls.appendColumn"
    >
      <Plus class="size-3" :stroke-width="1.8" />
    </button>

    <SpaceTiptapTableHandleMenu
      v-if="controls.menu.value"
      :menu="controls.menu.value"
      :geometry="controls.geometry.value"
      @close="controls.closeMenu"
      @move-row="controls.moveRow"
      @move-column="controls.moveColumn"
      @sort-row="controls.sortRow"
      @sort-column="controls.sortColumn"
      @set-tone="controls.setTone"
      @set-align="controls.setAlign"
      @clear-cells="controls.clearCells"
      @exec="controls.execCommand"
    />
  </template>
</template>
