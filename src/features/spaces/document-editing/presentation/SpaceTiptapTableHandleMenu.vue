<script setup lang="ts">
import {
  AlignCenter, AlignLeft, AlignRight, Check, ChevronRight, Eraser, PaintBucket, Trash2,
} from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { useElementSize, useEventListener } from "@vueuse/core";
import { computed, shallowRef, useTemplateRef } from "vue";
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
import { buildTableMenuActions } from "./table-menu-actions";
import type { TableMenuAnchor } from "./use-space-tiptap-table-controls";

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
  sortRow: [direction: SortDirection];
  sortColumn: [direction: SortDirection];
  setTone: [tone: TableCellTone | null];
  setAlign: [align: TableCellAlignment];
  clearCells: [];
  runCommand: [command: (editor: Editor) => void];
}>();

const { t } = useI18n();
const menuRef = useTemplateRef<HTMLElement>("menuRef");
const { width: menuWidth, height: menuHeight } = useElementSize(menuRef);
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
  const width = menuWidth.value || 224;
  const height = menuHeight.value || 360;
  const left = Math.min(Math.max(8, props.menu.left), globalThis.innerWidth - width - 12);
  const fitsBelow = props.menu.top + height <= globalThis.innerHeight - 12;
  const top = fitsBelow
    ? Math.max(8, props.menu.top)
    : Math.max(8, Math.min(props.menu.anchorBottom - height, globalThis.innerHeight - height - 12));
  const submenuLeft = left + width + 188 > globalThis.innerWidth;
  return { left, top, submenuLeft };
});

const actions = computed(() =>
  buildTableMenuActions(props.menu.kind, props.geometry, {
    moveRow: (delta) => emit("moveRow", delta),
    moveColumn: (delta) => emit("moveColumn", delta),
    duplicateRow: () => emit("duplicateRow"),
    duplicateColumn: () => emit("duplicateColumn"),
    sortRow: (dir) => emit("sortRow", dir),
    sortColumn: (dir) => emit("sortColumn", dir),
    runCommand: (command) => emit("runCommand", command),
  }),
);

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
  emit("runCommand", (editor) => {
    if (props.menu.kind === "row") editor.chain().focus().deleteRow().run();
    else if (props.menu.kind === "col") editor.chain().focus().deleteColumn().run();
    else editor.chain().focus().deleteTable().run();
  });
}

useEventListener(globalThis.window, "pointerdown", (event: PointerEvent) => {
  const target = event.target instanceof Element ? event.target : null;
  if (menuRef.value?.contains(target) || target?.closest("[data-table-control]")) return;
  emit("close");
});
useEventListener(globalThis.window, "keydown", (event: KeyboardEvent) => {
  if (event.key === "Escape") emit("close");
});
</script>

<template>
  <Teleport to="body">
    <div
      ref="menuRef"
      data-table-control
      data-testid="tiptap-table-handle-menu"
      :style="{ left: `${coords.left}px`, top: `${coords.top}px` }"
      :class="[POPOVER_SURFACE_CLASSES, 'fixed z-50 w-56 p-1.5 select-none']"
      @mousedown.prevent
    >
      <template v-for="action in actions" :key="action.id">
        <div v-if="action.dividerBefore" class="my-1 h-px bg-stroke-divider" />
        <button
          type="button"
          :disabled="action.disabled"
          :class="ITEM_CLASS"
          @mouseenter="openSubmenu = null"
          @click="action.run"
        >
          <component :is="action.icon" class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
          <span class="flex-1">{{ t(action.labelKey) }}</span>
          <Check v-if="action.active" class="size-3.5 text-fg-accent" :stroke-width="2" />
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
