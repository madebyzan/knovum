<script setup lang="ts">
import { Ellipsis, EllipsisVertical, Grip, Plus } from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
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
  return controls.hoveredEdge.value === "row" || (geo.row !== null && geo.row.index === geo.rowCount - 1);
});

const showAddColEdge = computed(() => {
  const geo = controls.geometry.value;
  if (!showHoverControls.value || !geo || controls.dragIndicator.value) return false;
  return controls.hoveredEdge.value === "col" || (geo.col !== null && geo.col.index === geo.colCount - 1);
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
      v-if="showHoverControls && controls.hoveredHandle.value === 'row' && controls.geometry.value.row"
      :style="{
        left: `${controls.geometry.value.tableRect.left}px`,
        top: `${controls.geometry.value.row.top}px`,
        width: `${controls.geometry.value.tableRect.width}px`,
        height: `${controls.geometry.value.row.height}px`,
      }"
      class="pointer-events-none absolute z-10 rounded-[2px] bg-fg-accent/[0.06]"
    />
    <div
      v-if="showHoverControls && controls.hoveredHandle.value === 'col' && controls.geometry.value.col"
      :style="{
        left: `${controls.geometry.value.col.left}px`,
        top: `${controls.geometry.value.tableRect.top}px`,
        width: `${controls.geometry.value.col.width}px`,
        height: `${controls.geometry.value.tableRect.height}px`,
      }"
      class="pointer-events-none absolute z-10 rounded-[2px] bg-fg-accent/[0.06]"
    />

    <div
      v-if="controls.geometry.value.cellSelection"
      data-testid="table-selection-frame"
      :style="{
        left: `${controls.geometry.value.cellSelection.left}px`,
        top: `${controls.geometry.value.cellSelection.top}px`,
        width: `${controls.geometry.value.cellSelection.width}px`,
        height: `${controls.geometry.value.cellSelection.height}px`,
      }"
      class="pointer-events-none absolute z-20 rounded-[2px]"
      :class="
        controls.geometry.value.cellSelection.mode === 'multi'
          ? 'border-2 border-fg-accent'
          : 'border-[1.5px] border-fg-accent/80'
      "
    />

    <UiTooltip
      v-if="controls.geometry.value.cellSelection"
      :text="t('spaces.richtext.table.cellActions')"
      side="top"
    >
      <button
        type="button"
        data-table-control
        data-testid="table-cells-handle"
        :aria-label="t('spaces.richtext.table.cellActions')"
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
          <Grip class="pointer-events-none size-3" :stroke-width="2" />
        </span>
      </button>
    </UiTooltip>

    <template v-if="showHoverControls">
      <UiTooltip v-if="controls.geometry.value.row" :text="t('spaces.richtext.table.rowActions')" side="left">
        <button
          type="button"
          data-table-control
          data-testid="table-row-handle"
          :aria-label="t('spaces.richtext.table.rowActions')"
          :style="{
            left: `${controls.geometry.value.tableRect.left - 20}px`,
            top: `${controls.geometry.value.row.top}px`,
            height: `${Math.max(24, controls.geometry.value.row.height)}px`,
          }"
          class="group/handle absolute z-30 flex w-5 transform-gpu cursor-grab items-center justify-center py-0.5 pr-1 active:cursor-grabbing"
          @mouseenter="controls.setHoveredHandle('row')"
          @mouseleave="controls.setHoveredHandle(null)"
          @mousedown.prevent.stop="controls.startRowHandle"
        >
          <span
            class="flex h-full w-3 items-center justify-center rounded-full transition-colors duration-100"
            :class="
              controls.menu.value?.kind === 'row' &&
              controls.menu.value.index === controls.geometry.value.row.index
                ? 'bg-fg-accent text-white shadow-sm'
                : 'bg-surface-control/95 text-fg-tertiary shadow-2xs group-hover/handle:bg-fg-accent group-hover/handle:text-white'
            "
          >
            <EllipsisVertical class="pointer-events-none size-3" :stroke-width="2" />
          </span>
        </button>
      </UiTooltip>

      <UiTooltip
        v-if="controls.geometry.value.col"
        :text="t('spaces.richtext.table.columnActions')"
        side="top"
      >
        <button
          type="button"
          data-table-control
          data-testid="table-col-handle"
          :aria-label="t('spaces.richtext.table.columnActions')"
          :style="{
            left: `${controls.geometry.value.col.left}px`,
            top: `${controls.geometry.value.tableRect.top - 20}px`,
            width: `${Math.max(28, controls.geometry.value.col.width)}px`,
          }"
          class="group/handle absolute z-30 flex h-5 transform-gpu cursor-grab items-center justify-center px-0.5 pb-1 active:cursor-grabbing"
          @mouseenter="controls.setHoveredHandle('col')"
          @mouseleave="controls.setHoveredHandle(null)"
          @mousedown.prevent.stop="controls.startColHandle"
        >
          <span
            class="flex h-3 w-full items-center justify-center rounded-full transition-colors duration-100"
            :class="
              controls.menu.value?.kind === 'col' &&
              controls.menu.value.index === controls.geometry.value.col.index
                ? 'bg-fg-accent text-white shadow-sm'
                : 'bg-surface-control/95 text-fg-tertiary shadow-2xs group-hover/handle:bg-fg-accent group-hover/handle:text-white'
            "
          >
            <Ellipsis class="pointer-events-none size-3" :stroke-width="2" />
          </span>
        </button>
      </UiTooltip>

      <UiTooltip v-if="showAddRowEdge" :text="t('spaces.richtext.table.addRow')" side="bottom">
        <button
          type="button"
          data-table-control
          data-table-edge="row"
          data-testid="table-edge-add-row"
          :aria-label="t('spaces.richtext.table.addRow')"
          :style="{
            left: `${controls.geometry.value.tableRect.left}px`,
            top: `${controls.geometry.value.tableRect.top + controls.geometry.value.tableRect.height}px`,
            width: `${controls.geometry.value.tableRect.width}px`,
          }"
          class="group/edge absolute z-20 flex pt-1"
          @mouseenter="controls.cancelHide"
          @mousedown.prevent
          @click="controls.appendRow"
        >
          <span
            class="flex h-4 w-full items-center justify-center rounded-md bg-surface-control/75 text-fg-tertiary transition-colors duration-100 group-hover/edge:bg-surface-control-hover group-hover/edge:text-fg-primary"
          >
            <Plus class="pointer-events-none size-3" :stroke-width="1.75" />
          </span>
        </button>
      </UiTooltip>

      <UiTooltip v-if="showAddColEdge" :text="t('spaces.richtext.table.addColumn')" side="right">
        <button
          type="button"
          data-table-control
          data-table-edge="col"
          data-testid="table-edge-add-column"
          :aria-label="t('spaces.richtext.table.addColumn')"
          :style="{
            left: `${controls.geometry.value.tableRect.left + controls.geometry.value.tableRect.width}px`,
            top: `${controls.geometry.value.tableRect.top}px`,
            height: `${controls.geometry.value.tableRect.height}px`,
          }"
          class="group/edge absolute z-20 flex pl-1"
          @mouseenter="controls.cancelHide"
          @mousedown.prevent
          @click="controls.appendColumn"
        >
          <span
            class="flex h-full w-4 items-center justify-center rounded-md bg-surface-control/75 text-fg-tertiary transition-colors duration-100 group-hover/edge:bg-surface-control-hover group-hover/edge:text-fg-primary"
          >
            <Plus class="pointer-events-none size-3" :stroke-width="1.75" />
          </span>
        </button>
      </UiTooltip>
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
