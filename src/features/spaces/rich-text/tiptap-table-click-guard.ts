import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";

const TABLE_CELL_CLICK_GUARD_KEY = new PluginKey("spaceTableCellClickGuard");
const INTERACTIVE_DESCENDANT_SELECTOR = "a, button, input, textarea, [contenteditable='false']";
const DRAG_DISTANCE_THRESHOLD_PX = 4;

interface CellDocRange {
  readonly start: number;
  readonly end: number;
}

interface PendingCellClick {
  readonly cellEl: HTMLTableCellElement;
  readonly startX: number;
  readonly startY: number;
}

function isPlainPrimaryClick(event: MouseEvent): boolean {
  if (event.button !== 0 || event.detail > 1) return false;
  return !(event.shiftKey || event.metaKey || event.ctrlKey || event.altKey);
}

function resolveCellDocRange(view: EditorView, cellEl: HTMLTableCellElement): CellDocRange | null {
  try {
    const rawPos = view.posAtDOM(cellEl, 0);
    const $pos = view.state.doc.resolve(rawPos);
    for (let depth = $pos.depth; depth > 0; depth -= 1) {
      const node = $pos.node(depth);
      if (node.type.name === "tableCell" || node.type.name === "tableHeader") {
        const cellPos = $pos.before(depth);
        return { start: cellPos + 1, end: cellPos + node.nodeSize - 1 };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function collectCellContentChildren(cellEl: HTMLTableCellElement): HTMLElement[] {
  const children: HTMLElement[] = [];
  for (const child of Array.from(cellEl.children)) {
    if (child instanceof HTMLElement && !child.classList.contains("column-resize-handle")) {
      children.push(child);
    }
  }
  return children;
}

function verticalDistanceToRect(rect: DOMRect, clientY: number): number {
  if (clientY < rect.top) return rect.top - clientY;
  if (clientY > rect.bottom) return clientY - rect.bottom;
  return 0;
}

function findClosestChildRect(children: readonly HTMLElement[], clientY: number): DOMRect {
  let closestRect = children[0]!.getBoundingClientRect();
  let minDistance = verticalDistanceToRect(closestRect, clientY);
  for (let i = 1; i < children.length; i += 1) {
    const rect = children[i]!.getBoundingClientRect();
    const distance = verticalDistanceToRect(rect, clientY);
    if (distance < minDistance) {
      minDistance = distance;
      closestRect = rect;
    }
  }
  return closestRect;
}

function resolveTargetPosInCell(
  view: EditorView,
  cellEl: HTMLTableCellElement,
  range: CellDocRange,
  clientX: number,
  clientY: number,
): { pos: number; bias: -1 | 1 } {
  const children = collectCellContentChildren(cellEl);
  if (!children.length) return { pos: range.end, bias: -1 };

  const firstRect = children[0]!.getBoundingClientRect();
  if (clientY < firstRect.top) return { pos: range.start, bias: 1 };

  const lastRect = children[children.length - 1]!.getBoundingClientRect();
  if (clientY > lastRect.bottom) return { pos: range.end, bias: -1 };

  const closestRect = findClosestChildRect(children, clientY);
  const clampedX = Math.min(Math.max(clientX, closestRect.left + 1), Math.max(closestRect.left + 1, closestRect.right - 1));
  const clampedY = Math.min(Math.max(clientY, closestRect.top + 1), Math.max(closestRect.top + 1, closestRect.bottom - 1));
  const hit = view.posAtCoords({ left: clampedX, top: clampedY });
  if (hit && hit.pos >= range.start && hit.pos <= range.end) {
    return { pos: hit.pos, bias: 1 };
  }

  return clientX <= (closestRect.left + closestRect.right) / 2
    ? { pos: range.start, bias: 1 }
    : { pos: range.end, bias: -1 };
}

function findGuardedCell(view: EditorView, target: Element | null): HTMLTableCellElement | null {
  if (!target || target.closest(INTERACTIVE_DESCENDANT_SELECTOR)) return null;
  const cellEl = target.closest("td, th");
  if (!(cellEl instanceof HTMLTableCellElement) || !view.dom.contains(cellEl)) return null;
  return cellEl;
}

function reconcileClickedCellSelection(view: EditorView, pending: PendingCellClick, upEvent: MouseEvent) {
  if (view.isDestroyed || !view.editable || !view.dom.contains(pending.cellEl)) return;
  if (view.state.selection instanceof CellSelection) return;
  if (Math.hypot(upEvent.clientX - pending.startX, upEvent.clientY - pending.startY) >= DRAG_DISTANCE_THRESHOLD_PX) {
    return;
  }

  const range = resolveCellDocRange(view, pending.cellEl);
  if (!range) return;

  const { selection } = view.state;
  if (selection.from >= range.start && selection.to <= range.end) return;

  const { pos, bias } = resolveTargetPosInCell(view, pending.cellEl, range, upEvent.clientX, upEvent.clientY);
  const nextSelection = TextSelection.near(view.state.doc.resolve(pos), bias);
  if (nextSelection.from < range.start || nextSelection.to > range.end) return;

  view.focus();
  view.dispatch(view.state.tr.setSelection(nextSelection));
}

export const TableCellClickGuard = Extension.create({
  name: "spaceTableCellClickGuard",
  addProseMirrorPlugins() {
    let pendingClick: PendingCellClick | null = null;
    let activeView: EditorView | null = null;

    const handleWindowMouseUp = (event: MouseEvent) => {
      globalThis.removeEventListener("mouseup", handleWindowMouseUp);
      const pending = pendingClick;
      const view = activeView;
      pendingClick = null;
      activeView = null;
      if (pending && view) reconcileClickedCellSelection(view, pending, event);
    };

    return [
      new Plugin({
        key: TABLE_CELL_CLICK_GUARD_KEY,
        view() {
          return {
            destroy() {
              globalThis.removeEventListener("mouseup", handleWindowMouseUp);
              pendingClick = null;
              activeView = null;
            },
          };
        },
        props: {
          handleDOMEvents: {
            mousedown(view, event) {
              if (!view.editable || !isPlainPrimaryClick(event) || view.dom.classList.contains("resize-cursor")) {
                return false;
              }
              const target = event.target instanceof Element ? event.target : null;
              const cellEl = findGuardedCell(view, target);
              if (!cellEl) return false;
              pendingClick = { cellEl, startX: event.clientX, startY: event.clientY };
              activeView = view;
              globalThis.removeEventListener("mouseup", handleWindowMouseUp);
              globalThis.addEventListener("mouseup", handleWindowMouseUp, { once: true });
              return false;
            },
          },
        },
      }),
    ];
  },
});
