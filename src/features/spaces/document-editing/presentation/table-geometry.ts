import type { Editor } from "@tiptap/vue-3";
import { CellSelection } from "@tiptap/pm/tables";

import { isTableHeaderColumn, isTableHeaderRow } from "../table-operations";

interface TableRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface TableRowAnchor {
  readonly index: number;
  readonly top: number;
  readonly height: number;
  readonly isHeader: boolean;
}

interface TableColAnchor {
  readonly index: number;
  readonly left: number;
  readonly width: number;
  readonly isHeader: boolean;
}

interface TableCellSelectionAnchor {
  readonly right: number;
  readonly centerY: number;
  readonly canMerge: boolean;
  readonly canSplit: boolean;
}

export interface TableControlGeometry {
  readonly tablePos: number;
  readonly tableRect: TableRect;
  readonly lastCellPos: number;
  readonly rowCount: number;
  readonly colCount: number;
  readonly row: TableRowAnchor | null;
  readonly col: TableColAnchor | null;
  readonly cellSelection: TableCellSelectionAnchor | null;
}

function findTablePos(editor: Editor, tableEl: HTMLTableElement): number | null {
  try {
    const raw = editor.view.posAtDOM(tableEl, 0);
    const $pos = editor.state.doc.resolve(raw);
    for (let depth = $pos.depth; depth >= 0; depth -= 1) {
      if ($pos.node(depth).type.name === "table") return $pos.before(depth);
    }
    if (editor.state.doc.nodeAt(raw)?.type.name === "table") return raw;
  } catch {
    return null;
  }
  return null;
}

function findLastCellPos(editor: Editor, tableEl: HTMLTableElement): number | null {
  const lastRow = tableEl.rows.item(tableEl.rows.length - 1);
  const lastCell = lastRow?.cells.item(lastRow.cells.length - 1);
  if (!lastCell) return null;
  try {
    return editor.view.posAtDOM(lastCell, 0);
  } catch {
    return null;
  }
}

function measureSelectionAnchor(
  editor: Editor,
  hostRect: DOMRect,
  tableEl: HTMLTableElement,
): TableCellSelectionAnchor | null {
  if (!(editor.state.selection instanceof CellSelection)) return null;
  const cells = tableEl.querySelectorAll<HTMLElement>("td.selectedCell, th.selectedCell");
  if (!cells.length) return null;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const cell of cells) {
    const rect = cell.getBoundingClientRect();
    right = Math.max(right, rect.right);
    top = Math.min(top, rect.top);
    bottom = Math.max(bottom, rect.bottom);
  }
  if (!Number.isFinite(right)) return null;
  return {
    right: Math.round(right - hostRect.left),
    centerY: Math.round((top + bottom) / 2 - hostRect.top),
    canMerge: Boolean(editor.can().mergeCells?.()),
    canSplit: Boolean(editor.can().splitCell?.()),
  };
}

function resolveRowAnchor(
  editor: Editor,
  tablePos: number,
  hostRect: DOMRect,
  cellEl: HTMLTableCellElement | null,
): TableRowAnchor | null {
  const rowEl = cellEl?.parentElement;
  if (!(rowEl instanceof HTMLTableRowElement)) return null;
  const rect = rowEl.getBoundingClientRect();
  return {
    index: rowEl.rowIndex,
    top: Math.round(rect.top - hostRect.top),
    height: Math.round(rect.height),
    isHeader: isTableHeaderRow(editor.state.doc, tablePos, rowEl.rowIndex),
  };
}

function resolveColAnchor(
  editor: Editor,
  tablePos: number,
  hostRect: DOMRect,
  cellEl: HTMLTableCellElement | null,
): TableColAnchor | null {
  if (!cellEl) return null;
  const rect = cellEl.getBoundingClientRect();
  return {
    index: cellEl.cellIndex,
    left: Math.round(rect.left - hostRect.left),
    width: Math.round(rect.width),
    isHeader: isTableHeaderColumn(editor.state.doc, tablePos, cellEl.cellIndex),
  };
}

export function measureTableGeometry(
  editor: Editor,
  host: HTMLElement,
  tableEl: HTMLTableElement,
  cellEl: HTMLTableCellElement | null,
): TableControlGeometry | null {
  const tablePos = findTablePos(editor, tableEl);
  const lastCellPos = findLastCellPos(editor, tableEl);
  if (tablePos === null || lastCellPos === null) return null;
  const hostRect = host.getBoundingClientRect();
  const wrapper = tableEl.closest(".tableWrapper") ?? tableEl;
  const rect = wrapper.getBoundingClientRect();
  const firstRow = tableEl.rows.item(0);
  return {
    tablePos,
    tableRect: {
      left: Math.round(rect.left - hostRect.left),
      top: Math.round(rect.top - hostRect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
    lastCellPos,
    rowCount: tableEl.rows.length,
    colCount: firstRow?.cells.length ?? 0,
    row: resolveRowAnchor(editor, tablePos, hostRect, cellEl),
    col: resolveColAnchor(editor, tablePos, hostRect, cellEl),
    cellSelection: measureSelectionAnchor(editor, hostRect, tableEl),
  };
}
