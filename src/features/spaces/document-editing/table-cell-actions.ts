import type { Editor } from "@tiptap/core";
import { CellSelection } from "@tiptap/pm/tables";

import type {
  TableCellAlignment,
  TableCellTone,
} from "../../../shared/rich-content/markdown/table-cell-attributes";

export interface SelectedCellStyle {
  readonly tone: TableCellTone | null;
  readonly align: TableCellAlignment | null;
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
    if (cell) tr.setNodeMarkup(pos, undefined, { ...cell.attrs, backgroundColor: tone });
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
    cell.descendants((child, offset) => {
      if (child.isTextblock && "textAlign" in child.attrs) {
        tr.setNodeMarkup(pos + 1 + offset, undefined, { ...child.attrs, textAlign: align });
      }
      return true;
    });
  }
  editor.view.dispatch(tr);
  editor.view.focus();
  return true;
}

export function readSelectedCellStyle(editor: Editor): SelectedCellStyle {
  const positions = selectedCellPositions(editor);
  if (!positions.length) return { tone: null, align: null };
  const first = editor.state.doc.nodeAt(positions[0]!);
  if (!first) return { tone: null, align: null };
  const tone = (first.attrs.backgroundColor as TableCellTone | null) ?? null;
  const align = (first.attrs.textAlign as TableCellAlignment | null) ?? null;
  const sameTone = positions.every(
    (pos) => ((editor.state.doc.nodeAt(pos)?.attrs.backgroundColor as TableCellTone | null) ?? null) === tone,
  );
  const sameAlign = positions.every(
    (pos) => ((editor.state.doc.nodeAt(pos)?.attrs.textAlign as TableCellAlignment | null) ?? null) === align,
  );
  return { tone: sameTone ? tone : null, align: sameAlign ? align : null };
}
