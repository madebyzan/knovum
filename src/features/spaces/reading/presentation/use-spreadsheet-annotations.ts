import { computed, nextTick, shallowRef, type ComputedRef, type Ref } from "vue";

import type { SpaceNodeAnnotation } from "../../knowledge/annotations/annotation-operations";
import { useNodeAnnotations } from "../../knowledge/annotations/use-node-annotations";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { indexSheetAnnotations, parseSpreadsheetRange } from "../spreadsheet-annotations";
import type { SpreadsheetSheetView } from "../spreadsheet-sheet-projection";
import type { SheetCommentDraft } from "./SpaceSpreadsheetAnnotationDrawer.vue";
import type { useSpreadsheetGrid } from "./use-spreadsheet-grid";

type SpreadsheetRowView = SpreadsheetSheetView["rows"][number];

export interface SpreadsheetAnnotationOptions {
  getNode: () => SpaceCanvasNode;
  activeSheet: ComputedRef<SpreadsheetSheetView | undefined>;
  columns: ComputedRef<readonly string[]>;
  visibleRows: ComputedRef<readonly SpreadsheetRowView[]>;
  grid: ReturnType<typeof useSpreadsheetGrid>;
  selectedSheetName: Ref<string | undefined>;
  findQuery: Ref<string>;
  scrollToRow: (rowIndex: number) => void;
}

/** Coordinates spreadsheet highlights, comment drafts, cell decorations, and jump-to-range navigation. */
export function useSpreadsheetAnnotations(options: SpreadsheetAnnotationOptions) {
  const annotations = useNodeAnnotations(options.getNode);
  const open = shallowRef(false);
  const activeId = shallowRef<string>();
  const commentDraft = shallowRef<SheetCommentDraft>();

  const cellDecorations = computed(() =>
    options.activeSheet.value
      ? indexSheetAnnotations(
          options.activeSheet.value.name,
          options.columns.value,
          options.visibleRows.value,
          annotations.annotations.value,
        )
      : new Map(),
  );

  async function highlightSelection(color: string) {
    const sheet = options.activeSheet.value;
    if (!sheet || !options.grid.selection.value) return;
    await annotations.createAnnotation({
      kind: "highlight",
      location: { kind: "sheet", sheet: sheet.name, range: options.grid.address.value },
      quote: options.grid.getTsv().trim(),
      style: { color },
    });
  }

  function startCommentDraft() {
    const sheet = options.activeSheet.value;
    if (!sheet || !options.grid.selection.value) return;
    commentDraft.value = {
      sheet: sheet.name,
      range: options.grid.address.value,
      quote: options.grid.getTsv().trim(),
    };
    open.value = true;
  }

  async function submitCommentDraft(body: string, color: string) {
    const draft = commentDraft.value;
    if (!draft) return;
    commentDraft.value = undefined;
    const created = await annotations.createAnnotation({
      kind: "comment",
      location: { kind: "sheet", sheet: draft.sheet, range: draft.range },
      quote: draft.quote,
      body,
      style: { color },
    });
    if (created) activeId.value = created.id;
  }

  async function jump(item: SpaceNodeAnnotation) {
    activeId.value = item.id;
    open.value = true;
    if (item.locator.location.kind !== "sheet") return;
    options.findQuery.value = "";
    options.selectedSheetName.value = item.locator.location.sheet;
    await nextTick();
    const bounds = parseSpreadsheetRange(
      item.locator.location.range,
      options.columns.value,
      options.visibleRows.value,
    );
    if (!bounds) return;
    options.grid.selection.value = {
      anchor: { row: bounds.r0, col: bounds.c0 },
      focus: { row: bounds.r1, col: bounds.c1 },
    };
    options.scrollToRow(bounds.r0);
  }

  function reset() {
    activeId.value = undefined;
    commentDraft.value = undefined;
  }

  return {
    items: annotations.annotations,
    open,
    activeId,
    commentDraft,
    cellDecorations,
    highlightSelection,
    startCommentDraft,
    submitCommentDraft,
    jump,
    reset,
    updateBody: (id: string, body: string) => void annotations.updateAnnotation(id, { body }),
    promote: (item: SpaceNodeAnnotation) => void annotations.promoteToCanvasNote(item),
    remove: (id: string) => void annotations.removeAnnotation(id),
  };
}
