import { CellSelection } from "@tiptap/pm/tables";
import type { Editor } from "@tiptap/vue-3";

import { isTableHeaderColumn, isTableHeaderRow } from "../table-operations";
import { findCellLogicalCoords, findTableTarget } from "./table-dom-targets";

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

interface TableCellSelectionAnchor extends TableRect {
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

interface MeasureTableGeometryParams {
  readonly editor: Editor;
  readonly host: HTMLElement;
  readonly tableEl: HTMLTableElement;
  readonly hoverCellEl: HTMLTableCellElement | null;
  readonly focusedCellEl: HTMLTableCellElement | null;
}

interface BoxBounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface TableRectContext {
  readonly hostRect: DOMRect;
  readonly wrapperRect: DOMRect;
}

interface TableAnchorContext {
  readonly editor: Editor;
  readonly tablePos: number;
  readonly rects: TableRectContext;
  readonly cellEl: HTMLTableCellElement | null;
}

function isShallowEqual<T extends object>(a: T | null, b: T | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (Object.keys(a) as Array<keyof T>).every((key) => a[key] === b[key]);
}

function isSameTableMeta(a: TableControlGeometry, b: TableControlGeometry): boolean {
  return (
    a.tablePos === b.tablePos &&
    a.lastCellPos === b.lastCellPos &&
    a.rowCount === b.rowCount &&
    a.colCount === b.colCount
  );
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

export function isPointerNearTable(
  event: PointerEvent,
  host: HTMLElement | null,
  geo: TableControlGeometry | null,
): boolean {
  if (!host || !geo) return false;
  const hostRect = host.getBoundingClientRect();
  const [x, y] = [event.clientX - hostRect.left, event.clientY - hostRect.top];
  const { left, top, width, height } = geo.tableRect;
  return (
    x >= left - HOVER_BRIDGE_PX &&
    x <= left + width + HOVER_BRIDGE_PX &&
    y >= top - HOVER_BRIDGE_PX &&
    y <= top + height + HOVER_BRIDGE_PX
  );
}

function clampHorizontalSpan(left: number, right: number, rects: TableRectContext) {
  const clampedLeft = Math.max(left, rects.wrapperRect.left);
  const clampedRight = Math.min(right, rects.wrapperRect.right);
  if (clampedRight <= clampedLeft) return null;
  return {
    left: Math.round(clampedLeft - rects.hostRect.left),
    right: Math.round(clampedRight - rects.hostRect.left),
    width: Math.round(clampedRight - clampedLeft),
  };
}

function buildBoxAnchor(
  bounds: BoxBounds,
  rects: TableRectContext,
  meta: Pick<TableCellSelectionAnchor, "mode" | "canMerge" | "canSplit">,
): TableCellSelectionAnchor | null {
  const span = clampHorizontalSpan(bounds.left, bounds.right, rects);
  if (!span) return null;
  return {
    ...span,
    top: Math.round(bounds.top - rects.hostRect.top),
    height: Math.round(bounds.bottom - bounds.top),
    centerY: Math.round((bounds.top + bounds.bottom) / 2 - rects.hostRect.top),
    ...meta,
  };
}

function measureSelectedCellsBounds(tableEl: HTMLTableElement): BoxBounds | null {
  const cells = tableEl.querySelectorAll<HTMLElement>("td.selectedCell, th.selectedCell");
  if (!cells.length) return null;
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const cell of cells) {
    const r = cell.getBoundingClientRect();
    [left, right, top, bottom] = [
      Math.min(left, r.left),
      Math.max(right, r.right),
      Math.min(top, r.top),
      Math.max(bottom, r.bottom),
    ];
  }
  return Number.isFinite(left) && Number.isFinite(right) ? { left, right, top, bottom } : null;
}

function measureSelectionAnchor(
  editor: Editor,
  rects: TableRectContext,
  tableEl: HTMLTableElement,
  focusedCellEl: HTMLTableCellElement | null,
): TableCellSelectionAnchor | null {
  const canSplit = Boolean(editor.can().splitCell?.());
  if (editor.state.selection instanceof CellSelection) {
    const bounds = measureSelectedCellsBounds(tableEl);
    return bounds
      ? buildBoxAnchor(bounds, rects, {
          mode: "multi",
          canMerge: Boolean(editor.can().mergeCells?.()),
          canSplit,
        })
      : null;
  }
  if (!focusedCellEl || !tableEl.contains(focusedCellEl)) return null;
  return buildBoxAnchor(focusedCellEl.getBoundingClientRect(), rects, {
    mode: "single",
    canMerge: false,
    canSplit,
  });
}

function resolveRowAnchor(ctx: TableAnchorContext, rowIndex: number): TableRowAnchor | null {
  const rowEl = ctx.cellEl?.parentElement;
  if (!(rowEl instanceof HTMLTableRowElement)) return null;
  const rect = rowEl.getBoundingClientRect();
  return {
    index: rowIndex,
    top: Math.round(rect.top - ctx.rects.hostRect.top),
    height: Math.round(rect.height),
    isHeader: isTableHeaderRow(ctx.editor.state.doc, ctx.tablePos, rowIndex),
  };
}

function resolveColAnchor(ctx: TableAnchorContext, colIndex: number): TableColAnchor | null {
  if (!ctx.cellEl) return null;
  const rect = ctx.cellEl.getBoundingClientRect();
  const span = clampHorizontalSpan(rect.left, rect.right, ctx.rects);
  if (!span) return null;
  return {
    index: colIndex,
    left: span.left,
    width: span.width,
    isHeader: isTableHeaderColumn(ctx.editor.state.doc, ctx.tablePos, colIndex),
  };
}

export function measureTableGeometry(params: MeasureTableGeometryParams): TableControlGeometry | null {
  const { editor, host, tableEl, hoverCellEl, focusedCellEl } = params;
  const target = findTableTarget(editor, tableEl);
  if (!target) return null;
  const hostRect = host.getBoundingClientRect();
  const wrapperRect = (tableEl.closest(".tableWrapper") ?? tableEl).getBoundingClientRect();
  const rects: TableRectContext = { hostRect, wrapperRect };
  const handleCell = hoverCellEl && tableEl.contains(hoverCellEl) ? hoverCellEl : null;
  const coords = findCellLogicalCoords(editor, target.tablePos, target.map, handleCell);
  const anchorCtx: TableAnchorContext = { editor, tablePos: target.tablePos, rects, cellEl: handleCell };
  return {
    tablePos: target.tablePos,
    tableRect: {
      left: Math.round(wrapperRect.left - hostRect.left),
      top: Math.round(wrapperRect.top - hostRect.top),
      width: Math.round(wrapperRect.width),
      height: Math.round(wrapperRect.height),
    },
    lastCellPos: target.tablePos + 1 + target.lastOffset + 1,
    rowCount: target.map.height,
    colCount: target.map.width,
    row: coords ? resolveRowAnchor(anchorCtx, coords.row) : null,
    col: coords ? resolveColAnchor(anchorCtx, coords.col) : null,
    cellSelection: measureSelectionAnchor(editor, rects, tableEl, focusedCellEl),
  };
}
