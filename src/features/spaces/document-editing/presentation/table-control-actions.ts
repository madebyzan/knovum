import type { Editor } from "@tiptap/vue-3";

import type {
  TableCellAlignment,
  TableCellTone,
} from "../../../../shared/rich-content/markdown/table-cell-attributes";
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
  executeTableEdit: (action: () => void) => void,
) {
  return {
    appendRow: () => {
      const geo = getGeometry();
      if (geo)
        executeTableEdit(() =>
          getEditor().chain().focus().setTextSelection(geo.lastCellPos).addRowAfter().run(),
        );
    },
    appendColumn: () => {
      const geo = getGeometry();
      if (geo)
        executeTableEdit(() =>
          getEditor().chain().focus().setTextSelection(geo.lastCellPos).addColumnAfter().run(),
        );
    },
    moveRow: (delta: -1 | 1) => {
      const geo = getGeometry();
      if (geo?.row) executeTableEdit(() => moveTableRowBy(getEditor(), geo.tablePos, geo.row!.index, delta));
    },
    moveColumn: (delta: -1 | 1) => {
      const geo = getGeometry();
      if (geo?.col)
        executeTableEdit(() => moveTableColumnBy(getEditor(), geo.tablePos, geo.col!.index, delta));
    },
    duplicateRow: () => {
      const geo = getGeometry();
      if (geo?.row) executeTableEdit(() => duplicateTableRow(getEditor(), geo.tablePos, geo.row!.index));
    },
    duplicateColumn: () => {
      const geo = getGeometry();
      if (geo?.col) executeTableEdit(() => duplicateTableColumn(getEditor(), geo.tablePos, geo.col!.index));
    },
    sortRow: (dir: SortDirection) => {
      const geo = getGeometry();
      if (geo?.row) executeTableEdit(() => sortTableRow(getEditor(), geo.tablePos, geo.row!.index, dir));
    },
    sortColumn: (dir: SortDirection) => {
      const geo = getGeometry();
      if (geo?.col) executeTableEdit(() => sortTableColumn(getEditor(), geo.tablePos, geo.col!.index, dir));
    },
    setTone: (tone: TableCellTone | null) => executeTableEdit(() => applyTableCellTone(getEditor(), tone)),
    setAlign: (align: TableCellAlignment) =>
      executeTableEdit(() => applyTableCellAlignment(getEditor(), align)),
    clearCells: () => executeTableEdit(() => clearTableCells(getEditor())),
    runCommand: (fn: (editor: Editor) => void) => executeTableEdit(() => fn(getEditor())),
  };
}
