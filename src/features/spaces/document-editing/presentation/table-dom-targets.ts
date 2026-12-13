import { TableMap } from "@tiptap/pm/tables";
import type { Editor } from "@tiptap/vue-3";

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

export function findTableTarget(editor: Editor, tableEl: HTMLTableElement) {
  const tablePos = findTablePos(editor, tableEl);
  if (tablePos === null) return null;
  const tableNode = editor.state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== "table") return null;
  const map = TableMap.get(tableNode);
  const lastOffset = map.map[map.map.length - 1];
  return lastOffset === undefined ? null : { tablePos, map, lastOffset };
}

export function findCellLogicalCoords(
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
