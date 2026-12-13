<script setup lang="ts">
import { Grip, MoreHorizontal, MoreVertical, Plus } from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { computed } from "vue";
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

const showHoverControls = computed(() =>
  Boolean(
    !controls.resizing.value &&
      !controls.selectingCells.value &&
      (controls.hoverVisible.value ||
        controls.menu.value?.kind === "row" ||
        controls.menu.value?.kind === "col" ||
        controls.dragIndicator.value),
  ),
);

const showAddRowEdge = computed(() => {
  const geo = controls.geometry.value;
  if (!showHoverControls.value || !geo || controls.dragIndicator.value) return false;
  return (
    controls.hoveredEdge.value === "row" ||
    (geo.row !== null && geo.row.index === geo.rowCount - 1)
  );
});

const showAddColEdge = computed(() => {
  const geo = controls.geometry.value;
  if (!showHoverControls.value || !geo || controls.dragIndicator.value) return false;
  return (
    controls.hoveredEdge.value === "col" ||
    (geo.col !== null && geo.col.index === geo.colCount - 1)
  );
});

const cellsGripExpanded = computed(() => {
  const sel = controls.geometry.value?.cellSelection;
  return Boolean(sel && (sel.mode === "multi" || controls.menu.value?.kind === "cells"));
});

function handleCellsClick(event: MouseEvent) {
  const el = event.currentTarget as HTMLElement | null;
  if (el) controls.openCellsMenu(el.getBoundingClientRect());
}
</script>

<template>
  <template v-if="controls.geometry.value && !controls.resizing.value">
    <div
      v-if="controls.geometry.value.cellSelection"
      data-testid="table-selection-frame"
      :style="{
        left: `${controls.geometry.value.cellSelection.left}px`,
        top: `${controls.geometry.value.cellSelection.top}px`,
        width: `${controls.geometry.value.cellSelection.width}px`,
        height: `${controls.geometry.value.cellSelection.height}px`,
      }"
      class="pointer-events-none absolute z-20 rounded-[2px] border-2 border-fg-accent"
    />

    <button
      v-if="controls.geometry.value.cellSelection"
      type="button"
      data-table-control
      data-testid="table-cells-handle"
      :aria-label="t('spaces.richtext.table.cellActions')"
      :title="t('spaces.richtext.table.cellActions')"
      :style="{
        left: `${controls.geometry.value.cellSelection.right - (cellsGripExpanded ? 10 : 6)}px`,
        top: `${controls.geometry.value.cellSelection.centerY - (cellsGripExpanded ? 10 : 6)}px`,
      }"
      class="group absolute z-30 grid place-items-center rounded-full"
      :class="[
        cellsGripExpanded ? 'size-5' : 'size-3 hover:size-5 hover:-translate-x-1 hover:-translate-y-1',
        controls.selectingCells.value && 'pointer-events-none opacity-0',
      ]"
      @mouseenter="controls.cancelHide"
      @mousedown.prevent
      @click="handleCellsClick"
    >
      <span
        v-if="!cellsGripExpanded"
        class="size-2 rounded-full bg-fg-accent ring-2 ring-surface-canvas transition-all duration-100 group-hover:hidden"
      />
      <span
        class="size-5 place-items-center rounded-full bg-fg-accent text-white shadow-sm transition-transform duration-100 hover:scale-105"
        :class="cellsGripExpanded ? 'grid' : 'hidden group-hover:grid'"
      >
        <Grip class="size-3" :stroke-width="2.1" />
      </span>
    </button>

    <template v-if="showHoverControls">
      <button
        v-if="controls.geometry.value.row"
        type="button"
        data-table-control
        data-testid="table-row-handle"
        :aria-label="t('spaces.richtext.table.rowActions')"
        :title="t('spaces.richtext.table.rowActions')"
        :style="{
          left: `${controls.geometry.value.tableRect.left - 14}px`,
          top: `${controls.geometry.value.row.top + 2}px`,
          height: `${Math.max(24, controls.geometry.value.row.height - 4)}px`,
        }"
        class="absolute z-30 flex w-3 cursor-grab items-center justify-center rounded-full transition-colors duration-100 active:cursor-grabbing"
        :class="
          controls.menu.value?.kind === 'row'
            ? 'bg-fg-accent text-white shadow-sm'
            : 'bg-surface-control/95 text-fg-tertiary shadow-2xs hover:bg-fg-accent hover:text-white'
        "
        @mouseenter="controls.cancelHide"
        @pointerdown="controls.startRowHandle"
      >
        <MoreVertical class="size-3" :stroke-width="2.1" />
      </button>

      <button
        v-if="controls.geometry.value.col"
        type="button"
        data-table-control
        data-testid="table-col-handle"
        :aria-label="t('spaces.richtext.table.columnActions')"
        :title="t('spaces.richtext.table.columnActions')"
        :style="{
          left: `${controls.geometry.value.col.left + 2}px`,
          top: `${controls.geometry.value.tableRect.top - 14}px`,
          width: `${Math.max(28, controls.geometry.value.col.width - 4)}px`,
        }"
        class="absolute z-30 flex h-3 cursor-grab items-center justify-center rounded-full transition-colors duration-100 active:cursor-grabbing"
        :class="
          controls.menu.value?.kind === 'col'
            ? 'bg-fg-accent text-white shadow-sm'
            : 'bg-surface-control/95 text-fg-tertiary shadow-2xs hover:bg-fg-accent hover:text-white'
        "
        @mouseenter="controls.cancelHide"
        @pointerdown="controls.startColHandle"
      >
        <MoreHorizontal class="size-3" :stroke-width="2.1" />
      </button>

      <button
        v-if="showAddRowEdge"
        type="button"
        data-table-control
        data-table-edge="row"
        data-testid="table-edge-add-row"
        :aria-label="t('spaces.richtext.table.addRow')"
        :title="t('spaces.richtext.table.addRow')"
        :style="{
          left: `${controls.geometry.value.tableRect.left}px`,
          top: `${controls.geometry.value.tableRect.top + controls.geometry.value.tableRect.height + 4}px`,
          width: `${controls.geometry.value.tableRect.width}px`,
        }"
        class="absolute z-20 flex h-4 items-center justify-center rounded-md bg-surface-control/75 text-fg-tertiary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
        @mouseenter="controls.cancelHide"
        @mousedown.prevent
        @click="controls.appendRow"
      >
        <Plus class="size-3" :stroke-width="1.8" />
      </button>

      <button
        v-if="showAddColEdge"
        type="button"
        data-table-control
        data-table-edge="col"
        data-testid="table-edge-add-column"
        :aria-label="t('spaces.richtext.table.addColumn')"
        :title="t('spaces.richtext.table.addColumn')"
        :style="{
          left: `${controls.geometry.value.tableRect.left + controls.geometry.value.tableRect.width + 4}px`,
          top: `${controls.geometry.value.tableRect.top}px`,
          height: `${controls.geometry.value.tableRect.height}px`,
        }"
        class="absolute z-20 flex w-4 items-center justify-center rounded-md bg-surface-control/75 text-fg-tertiary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
        @mouseenter="controls.cancelHide"
        @mousedown.prevent
        @click="controls.appendColumn"
      >
        <Plus class="size-3" :stroke-width="1.8" />
      </button>
    </template>

    <div
      v-if="controls.dragIndicator.value"
      data-testid="table-reorder-drop-line"
      :style="{
        left: `${controls.dragIndicator.value.left}px`,
        top: `${controls.dragIndicator.value.top}px`,
        width: `${controls.dragIndicator.value.width}px`,
        height: `${controls.dragIndicator.value.height}px`,
      }"
      class="pointer-events-none absolute z-40 rounded-full bg-fg-accent"
    />

    <SpaceTiptapTableHandleMenu
      v-if="controls.menu.value"
      :menu="controls.menu.value"
      :geometry="controls.geometry.value"
      :selected-style="controls.selectedStyle.value"
      @close="controls.closeMenu"
      @move-row="controls.moveRow"
      @move-column="controls.moveColumn"
      @duplicate-row="controls.duplicateRow"
      @duplicate-column="controls.duplicateColumn"
      @sort-row="controls.sortRow"
      @sort-column="controls.sortColumn"
      @set-tone="controls.setTone"
      @set-align="controls.setAlign"
      @clear-cells="controls.clearCells"
      @run-command="controls.runCommand"
    />
  </template>
</template>
