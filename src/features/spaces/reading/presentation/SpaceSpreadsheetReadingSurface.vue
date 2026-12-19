<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { useClipboardCopy } from "../../../../foundation/desktop/use-clipboard-copy";
import UiFindBar from "../../../../shared/ui/UiFindBar.vue";
import type { KnowledgeLocator } from "../../model/knowledge/schema/chunk";
import type { KnowledgeChunk } from "../../model/knowledge/schema/persisted-chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { ReaderViewState } from "../../model/reading/reader-navigation-snapshot";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import { projectSpreadsheetSheets } from "../spreadsheet-sheet-projection";
import { READER_VIEW_STATE_BRIDGE_KEY } from "./reader-view-state-bridge";
import SpaceSpreadsheetAnnotationDrawer from "./SpaceSpreadsheetAnnotationDrawer.vue";
import SpaceSpreadsheetFormulaBar from "./SpaceSpreadsheetFormulaBar.vue";
import SpaceSpreadsheetGrid from "./SpaceSpreadsheetGrid.vue";
import SpaceSpreadsheetStatusBar from "./SpaceSpreadsheetStatusBar.vue";
import type { SurfaceSelectionState } from "./use-reader-selection";
import { useSpreadsheetAnnotations } from "./use-spreadsheet-annotations";
import { useSpreadsheetGrid } from "./use-spreadsheet-grid";

const props = defineProps<{
  node: SpaceCanvasNode;
  chunks: readonly KnowledgeChunk[];
  loading: boolean;
  locator?: KnowledgeLocator | undefined;
  locateNonce?: number | undefined;
  quote?: string | undefined;
  viewState?: ReaderViewState | undefined;
}>();

const emit = defineEmits<{ surfaceSelection: [state: SurfaceSelectionState | undefined] }>();
const { t } = useI18n();
const viewStateBridge = inject(READER_VIEW_STATE_BRIDGE_KEY, undefined);
const gridView = useTemplateRef<InstanceType<typeof SpaceSpreadsheetGrid>>("gridView");
const selectedSheetName = shallowRef<string>();
const findOpen = shallowRef(false);
const findQuery = ref("");
const { copied, copy } = useClipboardCopy();

const sheets = computed(() => projectSpreadsheetSheets(props.chunks, props.node.data));
const sheetNames = computed(() => sheets.value.map((sheet) => sheet.name));
const activeSheet = computed(
  () => sheets.value.find((s) => s.name === selectedSheetName.value) ?? sheets.value[0],
);
const columns = computed(() => activeSheet.value?.columns ?? []);
const visibleRows = computed(() => {
  const sheet = activeSheet.value;
  if (!sheet) return [];
  const needle = findQuery.value.trim().toLowerCase();
  if (!needle) return sheet.rows;
  return sheet.rows.filter((row) =>
    [...row.cells.values()].some(
      (cell) => cell.value.toLowerCase().includes(needle) || cell.formula?.toLowerCase().includes(needle),
    ),
  );
});

const grid = useSpreadsheetGrid(columns, visibleRows);

const unregisterCapture = viewStateBridge?.registerCapture(() => ({
  kind: "spreadsheet",
  ...(activeSheet.value?.name ? { sheetName: activeSheet.value.name } : {}),
  ...(grid.selection.value?.anchor
    ? { activeRow: grid.selection.value.anchor.row, activeCol: grid.selection.value.anchor.col }
    : {}),
}));
onBeforeUnmount(() => unregisterCapture?.());

const sheetAnnotations = useSpreadsheetAnnotations({
  getNode: () => props.node,
  activeSheet,
  columns,
  visibleRows,
  grid,
  selectedSheetName,
  findQuery,
  scrollToRow: (rowIndex) => gridView.value?.scrollToRow(rowIndex),
});

const formulaText = computed(() => {
  const anchor = grid.selection.value?.anchor;
  const fallback = activeSheet.value?.name ?? "";
  if (!anchor) return fallback;
  const col = columns.value[anchor.col];
  const cell = col ? visibleRows.value[anchor.row]?.cells.get(col) : undefined;
  if (!cell) return fallback;
  return cell.formula ? `=${cell.formula}` : cell.value || fallback;
});

const highlightedChunkIndex = computed(() => {
  const loc = props.locator?.location;
  if (loc?.kind === "sheet") {
    const byRange = props.chunks.findIndex(
      (c) =>
        c.locator.location.kind === "sheet" &&
        c.locator.location.sheet === loc.sheet &&
        c.locator.location.range === loc.range,
    );
    if (byRange >= 0) return byRange;
  }
  const needle = props.quote?.trim();
  return needle ? props.chunks.findIndex((c) => c.text.includes(needle)) : -1;
});

function toggleFind() {
  findOpen.value = !findOpen.value;
  if (!findOpen.value) findQuery.value = "";
}
function handleCommandKey(event: KeyboardEvent) {
  const key = event.key.toLowerCase();
  if (key === "f") {
    event.preventDefault();
    findOpen.value = true;
  } else if (key === "c" && grid.selection.value) {
    event.preventDefault();
    void copy(grid.getTsv());
  } else if (key === "a") {
    event.preventDefault();
    grid.selectAll();
  }
}
function onKeyDown(event: KeyboardEvent) {
  if (event.key === "Escape" && grid.selection.value) {
    grid.selection.value = undefined;
    return;
  }
  if ((event.target as HTMLElement | null)?.closest("input, textarea")) return;
  if (grid.handleNavKey(event) || !(event.metaKey || event.ctrlKey)) return;
  handleCommandKey(event);
}

watch(
  () => [props.locator, props.viewState, props.locateNonce, props.quote, sheets.value.length] as const,
  ([locator, viewState]) => {
    if (viewState?.kind === "spreadsheet") {
      if (viewState.sheetName) selectedSheetName.value = viewState.sheetName;
      if (viewState.activeRow !== undefined) gridView.value?.scrollToRow(viewState.activeRow);
      return;
    }
    if (locator?.location.kind === "sheet") selectedSheetName.value = locator.location.sheet;
    const rowIdx = visibleRows.value.findIndex((r) => r.chunkIndex === highlightedChunkIndex.value);
    if (rowIdx >= 0) gridView.value?.scrollToRow(rowIdx);
  },
  { immediate: true },
);
watch(
  () => props.node.id,
  () => {
    selectedSheetName.value = undefined;
    sheetAnnotations.reset();
    findQuery.value = "";
    findOpen.value = false;
    grid.selection.value = undefined;
    emit("surfaceSelection", undefined);
  },
);
watch(selectedSheetName, () => {
  grid.selection.value = undefined;
  emit("surfaceSelection", undefined);
});
</script>

<template>
  <div
    data-reader-ignore-selection
    class="flex h-full min-h-0 flex-col bg-surface-canvas outline-none select-none"
    tabindex="0"
    @keydown="onKeyDown"
  >
    <SpaceSpreadsheetFormulaBar
      v-if="activeSheet"
      :address="grid.address.value"
      :formula-text="formulaText"
      :has-selection="Boolean(grid.selection.value)"
      :copied="copied"
      :find-open="findOpen"
      :annotations-open="sheetAnnotations.open.value"
      :annotation-count="sheetAnnotations.annotations.value.length"
      @copy="void copy(grid.getTsv())"
      @highlight="void sheetAnnotations.highlightSelection($event)"
      @comment="sheetAnnotations.startCommentDraft"
      @toggle-annotations="sheetAnnotations.open.value = !sheetAnnotations.open.value"
      @toggle-find="toggleFind"
    />
    <UiFindBar
      v-if="findOpen"
      v-model="findQuery"
      :match-current="visibleRows.length ? 1 : 0"
      :match-total="visibleRows.length"
      @close="toggleFind"
    />
    <div v-if="activeSheet" class="flex min-h-0 flex-1 overflow-hidden">
      <SpaceSpreadsheetGrid
        ref="gridView"
        :sheet="activeSheet"
        :columns="columns"
        :rows="visibleRows"
        :grid="grid"
        :highlighted-chunk-index="highlightedChunkIndex"
        :has-filter="Boolean(findQuery.trim())"
        :cell-decorations="sheetAnnotations.cellDecorations.value"
        @surface-selection="emit('surfaceSelection', $event)"
        @open-annotation="void sheetAnnotations.jump($event)"
      />
      <SpaceSpreadsheetAnnotationDrawer
        v-if="sheetAnnotations.open.value"
        :annotations="sheetAnnotations.annotations.value"
        :active-annotation-id="sheetAnnotations.activeId.value"
        :draft="sheetAnnotations.commentDraft.value"
        @close="sheetAnnotations.open.value = false"
        @submit-draft="(body, color) => void sheetAnnotations.submitCommentDraft(body, color)"
        @cancel-draft="sheetAnnotations.commentDraft.value = undefined"
        @jump="void sheetAnnotations.jump($event)"
        @save-body="sheetAnnotations.updateBody"
        @promote="sheetAnnotations.promote"
        @reveal-promoted="revealSpaceNode($event, 'focus')"
        @remove="sheetAnnotations.remove"
      />
    </div>
    <SpaceSpreadsheetStatusBar
      v-if="sheets.length"
      :sheet-names="sheetNames"
      :active-sheet-name="activeSheet?.name"
      :row-count="visibleRows.length"
      :column-count="columns.length"
      :summary="grid.summary.value"
      @select-sheet="selectedSheetName = $event"
    />
    <p v-if="!activeSheet && !loading" class="p-8 text-center text-caption text-fg-tertiary">
      {{ t("spaces.conversation.sourcePeek.noText") }}
    </p>
  </div>
</template>
