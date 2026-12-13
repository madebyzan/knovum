import { CellSelection, TableMap } from "@tiptap/pm/tables";
import type { Editor } from "@tiptap/vue-3";

import { isTableHeaderColumn, isTableHeaderRow } from "../table-operations";
import type {
  MeasureTableGeometryParams,
  TableCellSelectionAnchor,
  TableColAnchor,
  TableControlGeometry,
  TableRowAnchor,
} from "./table-geometry-types";

export type { MeasureTableGeometryParams, TableControlGeometry };

const HOVER_BRIDGE_PX = 28;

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

export function resolveHoveredTable(target: Element | null) {
  const cell = target?.closest(".tableWrapper td, .tableWrapper th") as HTMLTableCellElement | null;
  const table = (cell?.closest("table") ?? target?.closest(".tableWrapper table")) as HTMLTableElement | null;
  return { table, cell };
}

export function resolveActiveTableElement(
  hoverTableEl: HTMLTableElement | null,
  focusedCellEl: HTMLTableCellElement | null,
): HTMLTableElement | null {
  return hoverTableEl ?? focusedCellEl?.closest<HTMLTableElement>("table") ?? null;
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

function findTablePos(editor: Editor, tableEl: HTMLTableElement): number | null {
  try {
    const raw = editor.view.posAtDOM(tableEl, 0);
    const $pos = editor.state.doc.resolve(raw);
    for (let depth = $pos.depth; depth >= 0; depth -= 1) {
      if ($pos.node(depth).type.name === "table") return $pos.before(depth);
    }
    return editor.state.doc.nodeAt(raw)?.type.name === "table" ? raw : null;
  } catch {
    return null;
  }
}

function findTableTarget(editor: Editor, tableEl: HTMLTableElement) {
  const tablePos = findTablePos(editor, tableEl);
  if (tablePos === null) return null;
  const tableNode = editor.state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== "table") return null;
  const map = TableMap.get(tableNode);
  const lastOffset = map.map[map.map.length - 1];
  return lastOffset === undefined ? null : { tablePos, map, lastOffset };
}

function findCellLogicalCoords(
  editor: Editor,
  tablePos: number,
  map: TableMap,
  cellEl: HTMLTableCellElement | null,
) {
  if (!cellEl) return null;
  try {
    const $pos = editor.state.doc.resolve(editor.view.posAtDOM(cellEl, 0));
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
