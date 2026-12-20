<script setup lang="ts">
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  ChevronRight,
  Eraser,
  PaintBucket,
  Trash2,
} from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from "reka-ui";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import {
  TABLE_CELL_ALIGNMENTS,
  TABLE_CELL_TONES,
  type TableCellAlignment,
  type TableCellTone,
} from "../../../../shared/rich-content/markdown/table-cell-attributes";
import {
  MENU_ITEM_BASE_CLASSES,
  POPOVER_SURFACE_CLASSES,
  POPUP_ANIMATE_CLASSES,
} from "../../../../shared/ui/ui-classes";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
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
const ITEM_CLASS = `${MENU_ITEM_BASE_CLASSES} w-full px-2 text-left text-fg-primary hover:bg-surface-control-hover focus-visible:bg-surface-control-hover disabled:pointer-events-none disabled:opacity-40`;

const anchorStyle = computed(() => ({
  left: `${props.menu.anchorRect.left}px`,
  top: `${props.menu.anchorRect.top}px`,
  width: `${props.menu.anchorRect.width}px`,
  height: `${props.menu.anchorRect.height}px`,
}));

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

function handleOpenChange(open: boolean) {
  if (!open) emit("close");
}

function handleInteractOutside(event: Event) {
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest("[data-table-control]")) event.preventDefault();
}
</script>

<template>
  <PopoverRoot :open="true" @update:open="handleOpenChange">
    <PopoverAnchor as-child>
      <span class="pointer-events-none fixed" :style="anchorStyle" />
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        data-table-control
        data-testid="tiptap-table-handle-menu"
        :side="menu.kind === 'col' ? 'bottom' : 'right'"
        align="start"
        :side-offset="6"
        :collision-padding="8"
        avoid-collisions
        :class="[POPUP_ANIMATE_CLASSES, POPOVER_SURFACE_CLASSES, 'z-50 w-56 p-1 outline-none select-none']"
        @open-auto-focus.prevent
        @close-auto-focus.prevent
        @interact-outside="handleInteractOutside"
        @mousedown.prevent
      >
        <template v-for="action in actions" :key="action.id">
          <UiSeparator v-if="action.dividerBefore" class="my-1" />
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

        <UiSeparator v-if="actions.length" class="my-1" />

        <PopoverRoot :open="openSubmenu === 'color'">
          <PopoverAnchor as-child>
            <button
              type="button"
              :class="[ITEM_CLASS, openSubmenu === 'color' && 'bg-surface-control-hover']"
              @mouseenter="openSubmenu = 'color'"
              @click="openSubmenu = openSubmenu === 'color' ? null : 'color'"
            >
              <PaintBucket class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
              <span class="flex-1">{{ t("spaces.richtext.table.color") }}</span>
              <ChevronRight class="size-3.5 text-fg-tertiary" :stroke-width="1.65" />
            </button>
          </PopoverAnchor>
          <PopoverPortal>
            <PopoverContent
              data-table-control
              side="right"
              align="start"
              :side-offset="6"
              :collision-padding="8"
              avoid-collisions
              :class="[
                POPUP_ANIMATE_CLASSES,
                POPOVER_SURFACE_CLASSES,
                'z-50 w-44 p-1 outline-none select-none',
              ]"
              @open-auto-focus.prevent
              @close-auto-focus.prevent
              @mousedown.prevent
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
                  :style="{
                    backgroundColor: `color-mix(in oklab, ${TONE_SWATCH_VAR[tone]} 28%, transparent)`,
                  }"
                />
                <span class="flex-1">{{ t(`spaces.richtext.table.tones.${tone}`) }}</span>
                <Check v-if="selectedStyle.tone === tone" class="size-3.5 text-fg-accent" :stroke-width="2" />
              </button>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>

        <PopoverRoot :open="openSubmenu === 'align'">
          <PopoverAnchor as-child>
            <button
              type="button"
              :class="[ITEM_CLASS, openSubmenu === 'align' && 'bg-surface-control-hover']"
              @mouseenter="openSubmenu = 'align'"
              @click="openSubmenu = openSubmenu === 'align' ? null : 'align'"
            >
              <AlignLeft class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
              <span class="flex-1">{{ t("spaces.richtext.table.alignment") }}</span>
              <ChevronRight class="size-3.5 text-fg-tertiary" :stroke-width="1.65" />
            </button>
          </PopoverAnchor>
          <PopoverPortal>
            <PopoverContent
              data-table-control
              side="right"
              align="start"
              :side-offset="6"
              :collision-padding="8"
              avoid-collisions
              :class="[
                POPUP_ANIMATE_CLASSES,
                POPOVER_SURFACE_CLASSES,
                'z-50 w-40 p-1 outline-none select-none',
              ]"
              @open-auto-focus.prevent
              @close-auto-focus.prevent
              @mousedown.prevent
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
                <Check
                  v-if="selectedStyle.align === align"
                  class="size-3.5 text-fg-accent"
                  :stroke-width="2"
                />
              </button>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>

        <button
          type="button"
          :class="ITEM_CLASS"
          @mouseenter="openSubmenu = null"
          @click="emit('clearCells')"
        >
          <Eraser class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
          <span class="flex-1">{{ t(clearLabelKey) }}</span>
        </button>

        <UiSeparator class="my-1" />

        <button
          type="button"
          :class="[ITEM_CLASS, 'text-fg-danger hover:bg-surface-danger-subtle']"
          @mouseenter="openSubmenu = null"
          @click="handleDelete"
        >
          <Trash2 class="size-3.5" :stroke-width="1.65" />
          <span class="flex-1">{{ t(deleteLabelKey) }}</span>
        </button>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
