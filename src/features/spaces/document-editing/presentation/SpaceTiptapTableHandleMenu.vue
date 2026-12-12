<script setup lang="ts">
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowDownAZ, ArrowDownZA,
  ArrowLeft, ArrowRight, ArrowUp, Check, ChevronRight, Combine, Copy,
  Eraser, PaintBucket, PanelLeft, PanelTop, Plus, Split, Trash2,
} from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { useElementSize, useEventListener } from "@vueuse/core";
import { computed, shallowRef, useTemplateRef, type Component } from "vue";
import { useI18n } from "vue-i18n";

import { POPOVER_SURFACE_CLASSES } from "../../../../shared/ui/ui-classes";
import {
  TABLE_CELL_ALIGNMENTS,
  TABLE_CELL_TONES,
  type TableCellAlignment,
  type TableCellTone,
} from "../../rich-text/tiptap-table-schema";
import type { SelectedCellStyle } from "../table-cell-actions";
import type { SortDirection } from "../table-operations";
import type { TableControlGeometry } from "./table-geometry";
import type { TableMenuAnchor } from "./use-space-tiptap-table-controls";

interface ActionItem {
  readonly id: string;
  readonly labelKey: string;
  readonly icon: Component;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly dividerBefore?: boolean;
  readonly run: () => void;
}

const props = defineProps<{
  menu: TableMenuAnchor;
  geometry: TableControlGeometry;
  selectedStyle: SelectedCellStyle;
}>();

const emit = defineEmits<{
  close: [];
  moveRow: [delta: -1 | 1];
  moveColumn: [delta: -1 | 1];
  duplicateRow: [];
  duplicateColumn: [];
  sortRow: [dir: SortDirection];
  sortColumn: [dir: SortDirection];
  setTone: [tone: TableCellTone | null];
  setAlign: [align: TableCellAlignment];
  clearCells: [];
  exec: [fn: (editor: Editor) => void];
}>();

const { t } = useI18n();
const panelRef = useTemplateRef<HTMLElement>("panelRef");
const { width: panelWidth, height: panelHeight } = useElementSize(panelRef);
const openSubmenu = shallowRef<"color" | "align" | null>(null);

const TONE_SWATCH_VAR: Readonly<Record<TableCellTone, string>> = {
  gray: "var(--color-content-gray)",
  yellow: "var(--color-content-yellow)",
  green: "var(--color-content-green)",
  blue: "var(--color-content-blue)",
  purple: "var(--color-content-purple)",
  pink: "var(--color-content-pink)",
  red: "var(--color-content-red)",
};

const ALIGN_ICON = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const;
const ITEM_CLASS =
  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-caption text-fg-primary transition-colors duration-100 hover:bg-surface-control-hover disabled:pointer-events-none disabled:opacity-40";

const coords = computed(() => {
  const w = panelWidth.value || 224;
  const h = panelHeight.value || 360;
  const left = Math.min(Math.max(8, props.menu.left), globalThis.innerWidth - w - 12);
  const fitsBelow = props.menu.top + h <= globalThis.innerHeight - 12;
  const top = fitsBelow
    ? Math.max(8, props.menu.top)
    : Math.max(8, Math.min(props.menu.anchorBottom - h, globalThis.innerHeight - h - 12));
  const submenuLeft = left + w + 188 > globalThis.innerWidth;
  return { left, top, submenuLeft };
});

const actions = computed<readonly ActionItem[]>(() => {
  const { kind } = props.menu;
  const geo = props.geometry;
  if (kind === "row") {
    const idx = geo.row?.index ?? 0;
    return [
      ...(idx === 0
        ? [
            {
              id: "hdr",
              labelKey: "spaces.richtext.table.toggleHeaderRow",
              icon: PanelTop,
              active: Boolean(geo.row?.isHeader),
              run: () => emit("exec", (e) => e.chain().focus().toggleHeaderRow().run()),
            },
          ]
        : []),
      { id: "up", labelKey: "spaces.richtext.table.moveRowUp", icon: ArrowUp, disabled: idx <= 0, run: () => emit("moveRow", -1) },
      { id: "dn", labelKey: "spaces.richtext.table.moveRowDown", icon: ArrowDown, disabled: idx >= geo.rowCount - 1, run: () => emit("moveRow", 1) },
      { id: "ab", labelKey: "spaces.richtext.table.addRowBefore", icon: Plus, dividerBefore: true, run: () => emit("exec", (e) => e.chain().focus().addRowBefore().run()) },
      { id: "bl", labelKey: "spaces.richtext.table.addRowAfter", icon: Plus, run: () => emit("exec", (e) => e.chain().focus().addRowAfter().run()) },
      { id: "dup", labelKey: "spaces.richtext.table.duplicateRow", icon: Copy, run: () => emit("duplicateRow") },
      { id: "sa", labelKey: "spaces.richtext.table.sortRowAsc", icon: ArrowDownAZ, dividerBefore: true, run: () => emit("sortRow", "asc") },
      { id: "sd", labelKey: "spaces.richtext.table.sortRowDesc", icon: ArrowDownZA, run: () => emit("sortRow", "desc") },
    ];
  }
  if (kind === "col") {
    const idx = geo.col?.index ?? 0;
    return [
      { id: "hdr", labelKey: "spaces.richtext.table.toggleHeaderColumn", icon: PanelLeft, active: Boolean(geo.col?.isHeader), run: () => emit("exec", (e) => e.chain().focus().toggleHeaderColumn().run()) },
      { id: "lt", labelKey: "spaces.richtext.table.moveColumnLeft", icon: ArrowLeft, disabled: idx <= 0, run: () => emit("moveColumn", -1) },
      { id: "rt", labelKey: "spaces.richtext.table.moveColumnRight", icon: ArrowRight, disabled: idx >= geo.colCount - 1, run: () => emit("moveColumn", 1) },
      { id: "il", labelKey: "spaces.richtext.table.addColumnBefore", icon: Plus, dividerBefore: true, run: () => emit("exec", (e) => e.chain().focus().addColumnBefore().run()) },
      { id: "ir", labelKey: "spaces.richtext.table.addColumnAfter", icon: Plus, run: () => emit("exec", (e) => e.chain().focus().addColumnAfter().run()) },
      { id: "dup", labelKey: "spaces.richtext.table.duplicateColumn", icon: Copy, run: () => emit("duplicateColumn") },
      { id: "sa", labelKey: "spaces.richtext.table.sortColumnAsc", icon: ArrowDownAZ, dividerBefore: true, run: () => emit("sortColumn", "asc") },
      { id: "sd", labelKey: "spaces.richtext.table.sortColumnDesc", icon: ArrowDownZA, run: () => emit("sortColumn", "desc") },
    ];
  }
  const items: ActionItem[] = [];
  if (geo.cellSelection?.canMerge) {
    items.push({ id: "merge", labelKey: "spaces.richtext.table.mergeCells", icon: Combine, run: () => emit("exec", (e) => e.chain().focus().mergeCells().run()) });
  }
  if (geo.cellSelection?.canSplit) {
    items.push({ id: "split", labelKey: "spaces.richtext.table.splitCell", icon: Split, run: () => emit("exec", (e) => e.chain().focus().splitCell().run()) });
  }
  return items;
});

const clearLabelKey = computed(() =>
  props.menu.kind === "row"
    ? "spaces.richtext.table.clearRowContents"
    : props.menu.kind === "col"
      ? "spaces.richtext.table.clearColumnContents"
      : "spaces.richtext.table.clearContents",
);

const deleteLabelKey = computed(() =>
  props.menu.kind === "row"
    ? "spaces.richtext.table.deleteRow"
    : props.menu.kind === "col"
      ? "spaces.richtext.table.deleteColumn"
      : "spaces.richtext.table.delete",
);

function handleDelete() {
  emit("exec", (e) => {
    if (props.menu.kind === "row") e.chain().focus().deleteRow().run();
    else if (props.menu.kind === "col") e.chain().focus().deleteColumn().run();
    else e.chain().focus().deleteTable().run();
  });
}

useEventListener(globalThis.window, "pointerdown", (event: PointerEvent) => {
  const target = event.target instanceof Element ? event.target : null;
  if (panelRef.value?.contains(target) || target?.closest("[data-table-control]")) return;
  emit("close");
});
useEventListener(globalThis.window, "keydown", (event: KeyboardEvent) => {
  if (event.key === "Escape") emit("close");
});
</script>

<template>
  <Teleport to="body">
    <div
      ref="panelRef"
      data-table-control
      data-testid="tiptap-table-handle-menu"
      :style="{ left: `${coords.left}px`, top: `${coords.top}px` }"
      :class="[POPOVER_SURFACE_CLASSES, 'fixed z-50 w-56 p-1.5 select-none']"
      @mousedown.prevent
    >
      <template v-for="item in actions" :key="item.id">
        <div v-if="item.dividerBefore" class="my-1 h-px bg-stroke-divider" />
        <button
          type="button"
          :disabled="item.disabled"
          :class="ITEM_CLASS"
          @mouseenter="openSubmenu = null"
          @click="item.run"
        >
          <component :is="item.icon" class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
          <span class="flex-1">{{ t(item.labelKey) }}</span>
          <Check v-if="item.active" class="size-3.5 text-fg-accent" :stroke-width="2" />
        </button>
      </template>

      <div v-if="actions.length" class="my-1 h-px bg-stroke-divider" />

      <div class="relative" @mouseenter="openSubmenu = 'color'">
        <button
          type="button"
          :class="[ITEM_CLASS, openSubmenu === 'color' && 'bg-surface-control-hover']"
          @click="openSubmenu = openSubmenu === 'color' ? null : 'color'"
        >
          <PaintBucket class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
          <span class="flex-1">{{ t("spaces.richtext.table.color") }}</span>
          <ChevronRight class="size-3.5 text-fg-tertiary" :stroke-width="1.65" />
        </button>
        <div
          v-if="openSubmenu === 'color'"
          :class="[
            POPOVER_SURFACE_CLASSES,
            'absolute top-0 z-50 w-44 p-1.5',
            coords.submenuLeft ? 'right-full mr-1.5' : 'left-full ml-1.5',
          ]"
        >
          <button type="button" :class="ITEM_CLASS" @click="emit('setTone', null)">
            <span class="size-4 rounded-full border border-stroke-strong bg-surface-canvas" />
            <span class="flex-1">{{ t("spaces.richtext.table.clearColor") }}</span>
            <Check v-if="selectedStyle.tone === null" class="size-3.5 text-fg-accent" :stroke-width="2" />
          </button>
          <button
            v-for="tone in TABLE_CELL_TONES"
            :key="tone"
            type="button"
            :class="ITEM_CLASS"
            @click="emit('setTone', tone)"
          >
            <span
              class="size-4 rounded-full border border-stroke-default"
              :style="{ backgroundColor: `color-mix(in oklab, ${TONE_SWATCH_VAR[tone]} 28%, transparent)` }"
            />
            <span class="flex-1">{{ t(`spaces.richtext.table.tones.${tone}`) }}</span>
            <Check v-if="selectedStyle.tone === tone" class="size-3.5 text-fg-accent" :stroke-width="2" />
          </button>
        </div>
      </div>

      <div class="relative" @mouseenter="openSubmenu = 'align'">
        <button
          type="button"
          :class="[ITEM_CLASS, openSubmenu === 'align' && 'bg-surface-control-hover']"
          @click="openSubmenu = openSubmenu === 'align' ? null : 'align'"
        >
          <AlignLeft class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
          <span class="flex-1">{{ t("spaces.richtext.table.alignment") }}</span>
          <ChevronRight class="size-3.5 text-fg-tertiary" :stroke-width="1.65" />
        </button>
        <div
          v-if="openSubmenu === 'align'"
          :class="[
            POPOVER_SURFACE_CLASSES,
            'absolute top-0 z-50 w-40 p-1.5',
            coords.submenuLeft ? 'right-full mr-1.5' : 'left-full ml-1.5',
          ]"
        >
          <button
            v-for="align in TABLE_CELL_ALIGNMENTS"
            :key="align"
            type="button"
            :class="ITEM_CLASS"
            @click="emit('setAlign', align)"
          >
            <component :is="ALIGN_ICON[align]" class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
            <span class="flex-1">{{ t(`spaces.richtext.align.${align}`) }}</span>
            <Check v-if="selectedStyle.align === align" class="size-3.5 text-fg-accent" :stroke-width="2" />
          </button>
        </div>
      </div>

      <button type="button" :class="ITEM_CLASS" @mouseenter="openSubmenu = null" @click="emit('clearCells')">
        <Eraser class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
        <span class="flex-1">{{ t(clearLabelKey) }}</span>
      </button>

      <div class="my-1 h-px bg-stroke-divider" />

      <button
        type="button"
        class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-caption text-fg-danger transition-colors duration-100 hover:bg-surface-danger-subtle"
        @mouseenter="openSubmenu = null"
        @click="handleDelete"
      >
        <Trash2 class="size-3.5" :stroke-width="1.65" />
        <span class="flex-1">{{ t(deleteLabelKey) }}</span>
      </button>
    </div>
  </Teleport>
</template>
