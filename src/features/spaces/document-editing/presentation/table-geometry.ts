import type { Editor } from "@tiptap/vue-3";
import { CellSelection, TableMap } from "@tiptap/pm/tables";

import { isTableHeaderColumn, isTableHeaderRow } from "../table-operations";

const HOVER_BRIDGE_PX = 28;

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
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly right: number;
  readonly centerY: number;
  readonly mode: "single" | "multi";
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

interface BoxBounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function isShallowEqual<T extends object>(a: T | null, b: T | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  for (const key of Object.keys(a) as Array<keyof T>) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function isSameTableMeta(a: TableControlGeometry, b: TableControlGeometry): boolean {
  return a.tablePos === b.tablePos && a.lastCellPos === b.lastCellPos && a.rowCount === b.rowCount && a.colCount === b.colCount;
}

export function isSameTableGeometry(a: TableControlGeometry | null, b: TableControlGeometry | null): boolean {
  if (a === b) return true;
  if (!a || !b || !isSameTableMeta(a, b)) return false;
  return (
    isShallowEqual(a.tableRect, b.tableRect) &&
    isShallowEqual(a.row, b.row) &&
    isShallowEqual(a.col, b.col) &&
    isShallowEqual(a.cellSelection, b.cellSelection)
  );
}

export function resolveSelectionCell(editor: Editor): HTMLTableCellElement | null {
  const { $anchor } = editor.state.selection;
  for (let depth = $anchor.depth; depth > 0; depth -= 1) {
    const name = $anchor.node(depth).type.name;
    if (name === "tableCell" || name === "tableHeader") {
      const dom = editor.view.nodeDOM($anchor.before(depth));
      return dom instanceof HTMLTableCellElement ? dom : null;
    }
  }
  return null;
}

export function isPointerNearTable(event: PointerEvent, host: HTMLElement | null, geo: TableControlGeometry | null): boolean {
  if (!host || !geo) return false;
  const hostRect = host.getBoundingClientRect();
  const x = event.clientX - hostRect.left;
  const y = event.clientY - hostRect.top;
  const { left, top, width, height } = geo.tableRect;
  return x >= left - HOVER_BRIDGE_PX && x <= left + width + HOVER_BRIDGE_PX && y >= top - HOVER_BRIDGE_PX && y <= top + height + HOVER_BRIDGE_PX;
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

function findCellLogicalCoords(editor: Editor, tablePos: number, map: TableMap, cellEl: HTMLTableCellElement | null): { row: number; col: number } | null {
  if (!cellEl) return null;
  try {
    const raw = editor.view.posAtDOM(cellEl, 0);
    const $pos = editor.state.doc.resolve(raw);
    for (let depth = $pos.depth; depth > 0; depth -= 1) {
      const name = $pos.node(depth).type.name;
      if (name === "tableCell" || name === "tableHeader") {
        const rect = map.findCell($pos.before(depth) - (tablePos + 1));
        return { row: rect.top, col: rect.left };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function buildBoxAnchor(
  bounds: BoxBounds,
  hostRect: DOMRect,
  wrapperRect: DOMRect,
  mode: "single" | "multi",
  canMerge: boolean,
  canSplit: boolean,
): TableCellSelectionAnchor | null {
  const clampedLeft = Math.max(bounds.left, wrapperRect.left);
  const clampedRight = Math.min(bounds.right, wrapperRect.right);
  if (clampedRight <= clampedLeft) return null;
  return {
    left: Math.round(clampedLeft - hostRect.left),
    top: Math.round(bounds.top - hostRect.top),
    width: Math.round(clampedRight - clampedLeft),
    height: Math.round(bounds.bottom - bounds.top),
    right: Math.round(clampedRight - hostRect.left),
    centerY: Math.round((bounds.top + bounds.bottom) / 2 - hostRect.top),
    mode,
    canMerge,
    canSplit,
  };
}

function measureSelectedCellsBounds(tableEl: HTMLTableElement): BoxBounds | null {
  const cells = tableEl.querySelectorAll<HTMLElement>("td.selectedCell, th.selectedCell");
  if (!cells.length) return null;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const cell of cells) {
    const rect = cell.getBoundingClientRect();
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
    top = Math.min(top, rect.top);
    bottom = Math.max(bottom, rect.bottom);
  }
  return Number.isFinite(left) && Number.isFinite(right) ? { left, right, top, bottom } : null;
}

function measureSelectionAnchor(
  editor: Editor,
  hostRect: DOMRect,
  wrapperRect: DOMRect,
  tableEl: HTMLTableElement,
  focusedCellEl: HTMLTableCellElement | null,
): TableCellSelectionAnchor | null {
  if (editor.state.selection instanceof CellSelection) {
    const bounds = measureSelectedCellsBounds(tableEl);
    if (!bounds) return null;
    return buildBoxAnchor(bounds, hostRect, wrapperRect, "multi", Boolean(editor.can().mergeCells?.()), Boolean(editor.can().splitCell?.()));
  }
  if (!focusedCellEl || !tableEl.contains(focusedCellEl)) return null;
  return buildBoxAnchor(focusedCellEl.getBoundingClientRect(), hostRect, wrapperRect, "single", false, Boolean(editor.can().splitCell?.()));
}

function resolveRowAnchor(editor: Editor, tablePos: number, rowIndex: number, hostRect: DOMRect, cellEl: HTMLTableCellElement | null): TableRowAnchor | null {
  const rowEl = cellEl?.parentElement;
  if (!(rowEl instanceof HTMLTableRowElement)) return null;
  const rect = rowEl.getBoundingClientRect();
  return {
    index: rowIndex,
    top: Math.round(rect.top - hostRect.top),
    height: Math.round(rect.height),
    isHeader: isTableHeaderRow(editor.state.doc, tablePos, rowIndex),
  };
}

function resolveColAnchor(
  editor: Editor,
  tablePos: number,
  colIndex: number,
  hostRect: DOMRect,
  wrapperRect: DOMRect,
  cellEl: HTMLTableCellElement | null,
): TableColAnchor | null {
  if (!cellEl) return null;
  const rect = cellEl.getBoundingClientRect();
  const clampedLeft = Math.max(rect.left, wrapperRect.left);
  const clampedRight = Math.min(rect.right, wrapperRect.right);
  if (clampedRight <= clampedLeft) return null;
  return {
    index: colIndex,
    left: Math.round(clampedLeft - hostRect.left),
    width: Math.round(clampedRight - clampedLeft),
    isHeader: isTableHeaderColumn(editor.state.doc, tablePos, colIndex),
  };
}

export function measureTableGeometry(
  editor: Editor,
  host: HTMLElement,
  tableEl: HTMLTableElement,
  hoverCellEl: HTMLTableCellElement | null,
  focusedCellEl: HTMLTableCellElement | null,
): TableControlGeometry | null {
  const tablePos = findTablePos(editor, tableEl);
  if (tablePos === null) return null;
  const tableNode = editor.state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== "table") return null;
  const map = TableMap.get(tableNode);
  const lastOffset = map.map[map.map.length - 1];
  if (lastOffset === undefined) return null;
  const hostRect = host.getBoundingClientRect();
  const wrapper = tableEl.closest(".tableWrapper") ?? tableEl;
  const wrapperRect = wrapper.getBoundingClientRect();
  const handleCell = hoverCellEl && tableEl.contains(hoverCellEl) ? hoverCellEl : null;
  const coords = findCellLogicalCoords(editor, tablePos, map, handleCell);
  return {
    tablePos,
    tableRect: {
      left: Math.round(wrapperRect.left - hostRect.left),
      top: Math.round(wrapperRect.top - hostRect.top),
      width: Math.round(wrapperRect.width),
      height: Math.round(wrapperRect.height),
    },
    lastCellPos: tablePos + 1 + lastOffset + 1,
    rowCount: map.height,
    colCount: map.width,
    row: coords ? resolveRowAnchor(editor, tablePos, coords.row, hostRect, handleCell) : null,
    col: coords ? resolveColAnchor(editor, tablePos, coords.col, hostRect, wrapperRect, handleCell) : null,
    cellSelection: measureSelectionAnchor(editor, hostRect, wrapperRect, tableEl, focusedCellEl),
  };
}
