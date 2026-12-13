import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { CellSelection, TableMap } from "@tiptap/pm/tables";

export type SortDirection = "asc" | "desc";

interface TableContext {
  readonly node: ProseMirrorNode;
  readonly pos: number;
  readonly start: number;
  readonly map: TableMap;
}

interface AtomicSelectionTarget {
  readonly axis: "row" | "col";
  readonly index: number;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function resolveTableContext(doc: ProseMirrorNode, tablePos: number): TableContext | null {
  if (tablePos < 0 || tablePos >= doc.content.size) return null;
  const node = doc.nodeAt(tablePos);
  if (!node || node.type.name !== "table") return null;
  return { node, pos: tablePos, start: tablePos + 1, map: TableMap.get(node) };
}

function isSimpleGrid(map: TableMap): boolean {
  const seen = new Set<number>();
  for (const offset of map.map) {
    if (seen.has(offset)) return false;
    seen.add(offset);
  }
  return true;
}

function replaceTableNode(
  editor: Editor,
  ctx: TableContext,
  nextRows: readonly ProseMirrorNode[],
  selectionTarget?: AtomicSelectionTarget,
): boolean {
  const nextTable = ctx.node.type.create(ctx.node.attrs, nextRows, ctx.node.marks);
  const tr = editor.state.tr.replaceWith(ctx.pos, ctx.pos + ctx.node.nodeSize, nextTable);
  if (selectionTarget) {
    const nextCtx = resolveTableContext(tr.doc, ctx.pos);
    if (nextCtx) {
      const cellOffset =
        selectionTarget.axis === "row"
          ? nextCtx.map.map[selectionTarget.index * nextCtx.map.width]
          : nextCtx.map.map[selectionTarget.index];
      if (cellOffset !== undefined) {
        const $cell = tr.doc.resolve(nextCtx.start + cellOffset);
        tr.setSelection(
          selectionTarget.axis === "row"
            ? CellSelection.rowSelection($cell)
            : CellSelection.colSelection($cell),
        );
      }
    }
  }
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
  return true;
}

export function isTableHeaderRow(doc: ProseMirrorNode, tablePos: number, rowIndex: number): boolean {
  const ctx = resolveTableContext(doc, tablePos);
  if (!ctx || rowIndex < 0 || rowIndex >= ctx.node.childCount) return false;
  const row = ctx.node.child(rowIndex);
  return row.childCount > 0 && row.child(0).type.name === "tableHeader";
}

export function isTableHeaderColumn(doc: ProseMirrorNode, tablePos: number, colIndex: number): boolean {
  const ctx = resolveTableContext(doc, tablePos);
  if (!ctx || colIndex < 0 || colIndex >= ctx.map.width) return false;
  for (let row = 0; row < ctx.map.height; row += 1) {
    const offset = ctx.map.map[row * ctx.map.width + colIndex];
    if (offset === undefined) return false;
    const cell = ctx.node.nodeAt(offset);
    if (!cell || cell.type.name !== "tableHeader") return false;
  }
  return true;
}

export function selectTableRow(editor: Editor, tablePos: number, rowIndex: number): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  if (!ctx || rowIndex < 0 || rowIndex >= ctx.map.height) return false;
  const cellOffset = ctx.map.map[rowIndex * ctx.map.width];
  if (cellOffset === undefined) return false;
  const $cell = editor.state.doc.resolve(ctx.start + cellOffset);
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.rowSelection($cell)));
  editor.view.focus();
  return true;
}

export function selectTableColumn(editor: Editor, tablePos: number, colIndex: number): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  if (!ctx || colIndex < 0 || colIndex >= ctx.map.width) return false;
  const cellOffset = ctx.map.map[colIndex];
  if (cellOffset === undefined) return false;
  const $cell = editor.state.doc.resolve(ctx.start + cellOffset);
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.colSelection($cell)));
  editor.view.focus();
  return true;
}

export function moveTableRowTo(
  editor: Editor,
  tablePos: number,
  fromIndex: number,
  toIndex: number,
): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  if (!ctx || !isSimpleGrid(ctx.map)) return false;
  if (fromIndex < 0 || fromIndex >= ctx.node.childCount) return false;
  if (toIndex < 0 || toIndex >= ctx.node.childCount || fromIndex === toIndex) return false;
  const rows: ProseMirrorNode[] = [];
  ctx.node.forEach((row) => rows.push(row));
  const [moved] = rows.splice(fromIndex, 1);
  if (!moved) return false;
  rows.splice(toIndex, 0, moved);
  return replaceTableNode(editor, ctx, rows, { axis: "row", index: toIndex });
}

export function moveTableColumnTo(
  editor: Editor,
  tablePos: number,
  fromIndex: number,
  toIndex: number,
): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  if (!ctx || !isSimpleGrid(ctx.map)) return false;
  if (fromIndex < 0 || fromIndex >= ctx.map.width) return false;
  if (toIndex < 0 || toIndex >= ctx.map.width || fromIndex === toIndex) return false;
  const nextRows: ProseMirrorNode[] = [];
  ctx.node.forEach((row) => {
    const cells: ProseMirrorNode[] = [];
    row.forEach((cell) => cells.push(cell));
    const [moved] = cells.splice(fromIndex, 1);
    if (moved) cells.splice(toIndex, 0, moved);
    nextRows.push(row.type.create(row.attrs, cells, row.marks));
  });
  return replaceTableNode(editor, ctx, nextRows, { axis: "col", index: toIndex });
}

export function moveTableRowBy(editor: Editor, tablePos: number, rowIndex: number, delta: -1 | 1): boolean {
  return moveTableRowTo(editor, tablePos, rowIndex, rowIndex + delta);
}

export function moveTableColumnBy(
  editor: Editor,
  tablePos: number,
  colIndex: number,
  delta: -1 | 1,
): boolean {
  return moveTableColumnTo(editor, tablePos, colIndex, colIndex + delta);
}

export function duplicateTableRow(editor: Editor, tablePos: number, rowIndex: number): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  if (!ctx || !isSimpleGrid(ctx.map) || rowIndex < 0 || rowIndex >= ctx.node.childCount) return false;
  const rows: ProseMirrorNode[] = [];
  ctx.node.forEach((row) => rows.push(row));
  const source = rows[rowIndex];
  if (!source) return false;
  rows.splice(rowIndex + 1, 0, source.copy(source.content));
  return replaceTableNode(editor, ctx, rows, { axis: "row", index: rowIndex + 1 });
}

export function duplicateTableColumn(editor: Editor, tablePos: number, colIndex: number): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  if (!ctx || !isSimpleGrid(ctx.map) || colIndex < 0 || colIndex >= ctx.map.width) return false;
  const nextRows: ProseMirrorNode[] = [];
  ctx.node.forEach((row) => {
    const cells: ProseMirrorNode[] = [];
    row.forEach((cell) => cells.push(cell));
    const source = cells[colIndex];
    if (source) cells.splice(colIndex + 1, 0, source.copy(source.content));
    nextRows.push(row.type.create(row.attrs, cells, row.marks));
  });
  return replaceTableNode(editor, ctx, nextRows, { axis: "col", index: colIndex + 1 });
}

export function sortTableColumn(
  editor: Editor,
  tablePos: number,
  colIndex: number,
  direction: SortDirection,
): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  if (!ctx || !isSimpleGrid(ctx.map) || colIndex < 0 || colIndex >= ctx.map.width) return false;
  const rows: ProseMirrorNode[] = [];
  ctx.node.forEach((row) => rows.push(row));
  const hasHeader = isTableHeaderRow(editor.state.doc, tablePos, 0);
  const head = hasHeader ? rows.slice(0, 1) : [];
  const body = hasHeader ? rows.slice(1) : rows;
  if (body.length < 2) return false;
  const factor = direction === "asc" ? 1 : -1;
  const sorted = body.toSorted(
    (a, b) =>
      collator.compare(
        (a.maybeChild(colIndex)?.textContent ?? "").trim(),
        (b.maybeChild(colIndex)?.textContent ?? "").trim(),
      ) * factor,
  );
  return replaceTableNode(editor, ctx, [...head, ...sorted], { axis: "col", index: colIndex });
}

export function sortTableRow(
  editor: Editor,
  tablePos: number,
  rowIndex: number,
  direction: SortDirection,
): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  if (!ctx || !isSimpleGrid(ctx.map) || rowIndex < 0 || rowIndex >= ctx.node.childCount) return false;
  const startCol = isTableHeaderColumn(editor.state.doc, tablePos, 0) ? 1 : 0;
  if (ctx.map.width - startCol < 2) return false;
  const targetRow = ctx.node.child(rowIndex);
  const factor = direction === "asc" ? 1 : -1;
  const indices = Array.from({ length: ctx.map.width - startCol }, (_, i) => i + startCol);
  indices.sort(
    (a, b) =>
      collator.compare(
        (targetRow.maybeChild(a)?.textContent ?? "").trim(),
        (targetRow.maybeChild(b)?.textContent ?? "").trim(),
      ) * factor,
  );
  const order = [...Array.from({ length: startCol }, (_, i) => i), ...indices];
  const nextRows: ProseMirrorNode[] = [];
  ctx.node.forEach((row) => {
    nextRows.push(
      row.type.create(
        row.attrs,
        order.map((col) => row.child(col)),
        row.marks,
      ),
    );
  });
  return replaceTableNode(editor, ctx, nextRows, { axis: "row", index: rowIndex });
}
