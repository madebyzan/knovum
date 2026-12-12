import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { CellSelection, TableMap } from "@tiptap/pm/tables";

import type { TableCellAlignment, TableCellTone } from "../rich-text/tiptap-table-schema";

export type SortDirection = "asc" | "desc";

interface TableContext {
  readonly node: ProseMirrorNode;
  readonly pos: number;
  readonly start: number;
  readonly map: TableMap;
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

function replaceTableNode(editor: Editor, ctx: TableContext, nextRows: readonly ProseMirrorNode[]): boolean {
  const nextTable = ctx.node.type.create(ctx.node.attrs, nextRows, ctx.node.marks);
  const tr = editor.state.tr.replaceWith(ctx.pos, ctx.pos + ctx.node.nodeSize, nextTable);
  editor.view.dispatch(tr.scrollIntoView());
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

export function moveTableRowBy(
  editor: Editor,
  tablePos: number,
  rowIndex: number,
  delta: -1 | 1,
): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  const targetIndex = rowIndex + delta;
  if (!ctx || !isSimpleGrid(ctx.map)) return false;
  if (rowIndex < 0 || targetIndex < 0 || targetIndex >= ctx.node.childCount) return false;
  const rows: ProseMirrorNode[] = [];
  ctx.node.forEach((row) => rows.push(row));
  const [moved] = rows.splice(rowIndex, 1);
  if (!moved) return false;
  rows.splice(targetIndex, 0, moved);
  replaceTableNode(editor, ctx, rows);
  selectTableRow(editor, tablePos, targetIndex);
  return true;
}

export function moveTableColumnBy(
  editor: Editor,
  tablePos: number,
  colIndex: number,
  delta: -1 | 1,
): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  const targetIndex = colIndex + delta;
  if (!ctx || !isSimpleGrid(ctx.map)) return false;
  if (colIndex < 0 || targetIndex < 0 || targetIndex >= ctx.map.width) return false;
  const nextRows: ProseMirrorNode[] = [];
  ctx.node.forEach((row) => {
    const cells: ProseMirrorNode[] = [];
    row.forEach((cell) => cells.push(cell));
    const [moved] = cells.splice(colIndex, 1);
    if (moved) cells.splice(targetIndex, 0, moved);
    nextRows.push(row.type.create(row.attrs, cells, row.marks));
  });
  replaceTableNode(editor, ctx, nextRows);
  selectTableColumn(editor, tablePos, targetIndex);
  return true;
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
  const sorted = [...body].sort((a, b) => {
    const leftText = (a.maybeChild(colIndex)?.textContent ?? "").trim();
    const rightText = (b.maybeChild(colIndex)?.textContent ?? "").trim();
    return collator.compare(leftText, rightText) * factor;
  });
  return replaceTableNode(editor, ctx, [...head, ...sorted]);
}

export function sortTableRow(
  editor: Editor,
  tablePos: number,
  rowIndex: number,
  direction: SortDirection,
): boolean {
  const ctx = resolveTableContext(editor.state.doc, tablePos);
  if (!ctx || !isSimpleGrid(ctx.map) || rowIndex < 0 || rowIndex >= ctx.node.childCount) return false;
  const targetRow = ctx.node.child(rowIndex);
  if (targetRow.childCount < 2) return false;
  const cells: ProseMirrorNode[] = [];
  targetRow.forEach((cell) => cells.push(cell));
  const factor = direction === "asc" ? 1 : -1;
  const sortedCells = [...cells].sort(
    (a, b) => collator.compare(a.textContent.trim(), b.textContent.trim()) * factor,
  );
  const nextRows: ProseMirrorNode[] = [];
  ctx.node.forEach((row, index) => {
    nextRows.push(index === rowIndex ? row.type.create(row.attrs, sortedCells, row.marks) : row);
  });
  return replaceTableNode(editor, ctx, nextRows);
}

function selectedCellPositions(editor: Editor): number[] {
  const { selection } = editor.state;
  if (selection instanceof CellSelection) {
    const positions: number[] = [];
    selection.forEachCell((_node, pos) => positions.push(pos));
    return positions;
  }
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const name = $from.node(depth).type.name;
    if (name === "tableCell" || name === "tableHeader") return [$from.before(depth)];
  }
  return [];
}

export function clearTableCells(editor: Editor): boolean {
  const positions = selectedCellPositions(editor);
  const paragraph = editor.state.schema.nodes.paragraph;
  if (!positions.length || !paragraph) return false;
  const tr = editor.state.tr;
  for (let i = positions.length - 1; i >= 0; i -= 1) {
    const pos = positions[i]!;
    const cell = tr.doc.nodeAt(pos);
    if (!cell) continue;
    tr.replaceWith(pos + 1, pos + cell.nodeSize - 1, paragraph.create());
  }
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
  return true;
}

export function applyTableCellTone(editor: Editor, tone: TableCellTone | null): boolean {
  const positions = selectedCellPositions(editor);
  if (!positions.length) return false;
  const tr = editor.state.tr;
  for (const pos of positions) {
    const cell = tr.doc.nodeAt(pos);
    if (!cell) continue;
    tr.setNodeMarkup(pos, undefined, { ...cell.attrs, backgroundColor: tone });
  }
  editor.view.dispatch(tr);
  editor.view.focus();
  return true;
}

export function applyTableCellAlignment(editor: Editor, align: TableCellAlignment): boolean {
  const positions = selectedCellPositions(editor);
  if (!positions.length) return false;
  const tr = editor.state.tr;
  for (const pos of positions) {
    const cell = tr.doc.nodeAt(pos);
    if (!cell) continue;
    tr.setNodeMarkup(pos, undefined, { ...cell.attrs, textAlign: align });
  }
  editor.view.dispatch(tr);
  editor.chain().focus().setTextAlign(align).run();
  return true;
}
