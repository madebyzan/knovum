import type { Editor } from "@tiptap/vue-3";

import type { TableCellAlignment, TableCellTone } from "../../rich-text/tiptap-table-schema";
import { applyTableCellAlignment, applyTableCellTone, clearTableCells } from "../table-cell-actions";
import {
  duplicateTableColumn,
  duplicateTableRow,
  moveTableColumnBy,
  moveTableRowBy,
  sortTableColumn,
  sortTableRow,
  type SortDirection,
} from "../table-operations";
import type { TableControlGeometry } from "./table-geometry";

export function createTableControlActions(
  getEditor: () => Editor,
  getGeometry: () => TableControlGeometry | null,
  runAndSync: (action: () => void) => void,
) {
  return {
    appendRow: () => {
      const geo = getGeometry();
      if (geo)
        runAndSync(() => getEditor().chain().focus().setTextSelection(geo.lastCellPos).addRowAfter().run());
    },
    appendColumn: () => {
      const geo = getGeometry();
      if (geo)
        runAndSync(() =>
          getEditor().chain().focus().setTextSelection(geo.lastCellPos).addColumnAfter().run(),
        );
    },
    moveRow: (delta: -1 | 1) => {
      const geo = getGeometry();
      if (geo?.row) runAndSync(() => moveTableRowBy(getEditor(), geo.tablePos, geo.row!.index, delta));
    },
    moveColumn: (delta: -1 | 1) => {
      const geo = getGeometry();
      if (geo?.col) runAndSync(() => moveTableColumnBy(getEditor(), geo.tablePos, geo.col!.index, delta));
    },
    duplicateRow: () => {
      const geo = getGeometry();
      if (geo?.row) runAndSync(() => duplicateTableRow(getEditor(), geo.tablePos, geo.row!.index));
    },
    duplicateColumn: () => {
      const geo = getGeometry();
      if (geo?.col) runAndSync(() => duplicateTableColumn(getEditor(), geo.tablePos, geo.col!.index));
    },
    sortRow: (dir: SortDirection) => {
      const geo = getGeometry();
      if (geo?.row) runAndSync(() => sortTableRow(getEditor(), geo.tablePos, geo.row!.index, dir));
    },
    sortColumn: (dir: SortDirection) => {
      const geo = getGeometry();
      if (geo?.col) runAndSync(() => sortTableColumn(getEditor(), geo.tablePos, geo.col!.index, dir));
    },
    setTone: (tone: TableCellTone | null) => runAndSync(() => applyTableCellTone(getEditor(), tone)),
    setAlign: (align: TableCellAlignment) => runAndSync(() => applyTableCellAlignment(getEditor(), align)),
    clearCells: () => runAndSync(() => clearTableCells(getEditor())),
    runCommand: (fn: (editor: Editor) => void) => runAndSync(() => fn(getEditor())),
  };
}
