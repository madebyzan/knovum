import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { CellSelection, columnResizingPluginKey } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";

const TABLE_RESIZE_GUARD_KEY = new PluginKey("spaceTableResizeGuard");
const TABLE_CELL_CLICK_GUARD_KEY = new PluginKey("spaceTableCellClickGuard");
const INTERACTIVE_DESCENDANT_SELECTOR = "a, button, input, textarea, [contenteditable='false']";

interface CellDocMeta {
  readonly cellPos: number;
  readonly start: number;
  readonly end: number;
}

function isPlainPrimaryClick(event: MouseEvent): boolean {
  if (event.button !== 0 || event.detail > 1) return false;
  return !(event.shiftKey || event.metaKey || event.ctrlKey || event.altKey);
}

function canGuardMouseDown(view: EditorView, event: MouseEvent): boolean {
  if (!view.editable || !isPlainPrimaryClick(event)) return false;
  if (view.dom.classList.contains("resize-cursor")) return false;
  return !columnResizingPluginKey.getState(view.state)?.dragging;
}

function resolveCellDocMeta(view: EditorView, cellEl: HTMLTableCellElement): CellDocMeta | null {
  try {
    const rawPos = view.posAtDOM(cellEl, 0);
    const $pos = view.state.doc.resolve(rawPos);
    for (let depth = $pos.depth; depth > 0; depth -= 1) {
      const node = $pos.node(depth);
      if (node.type.name === "tableCell" || node.type.name === "tableHeader") {
        const cellPos = $pos.before(depth);
        return { cellPos, start: cellPos + 1, end: cellPos + node.nodeSize - 1 };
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

interface CellHitContext {
  readonly view: EditorView;
  readonly cellEl: HTMLTableCellElement;
  readonly meta: CellDocMeta;
}

interface EmptyAreaDragParams {
  readonly view: EditorView;
  readonly tableEl: HTMLTableElement;
  readonly anchorCellEl: HTMLTableCellElement;
  readonly anchorCellPos: number;
  readonly onCleanup: (abort: AbortController) => void;
}

function resolveTargetPosInCell(
  ctx: CellHitContext,
  point: { readonly clientX: number; readonly clientY: number },
): { pos: number; bias: -1 | 1 } {
  const { view, cellEl, meta } = ctx;
  const { clientX, clientY } = point;
  const children = collectCellContentChildren(cellEl);
  if (!children.length) return { pos: meta.end, bias: -1 };

  const firstRect = children[0]!.getBoundingClientRect();
  if (clientY < firstRect.top) return { pos: meta.start, bias: 1 };

  const lastRect = children[children.length - 1]!.getBoundingClientRect();
  if (clientY > lastRect.bottom) return { pos: meta.end, bias: -1 };

  const closestRect = findClosestChildRect(children, clientY);
  const clampedX = Math.min(
    Math.max(clientX, closestRect.left + 1),
    Math.max(closestRect.left + 1, closestRect.right - 1),
  );
  const clampedY = Math.min(
    Math.max(clientY, closestRect.top + 1),
    Math.max(closestRect.top + 1, closestRect.bottom - 1),
  );
  const hit = view.posAtCoords({ left: clampedX, top: clampedY });
  if (hit && hit.pos >= meta.start && hit.pos <= meta.end) return { pos: hit.pos, bias: 1 };

  return clientX <= (closestRect.left + closestRect.right) / 2
    ? { pos: meta.start, bias: 1 }
    : { pos: meta.end, bias: -1 };
}

function findGuardedCell(view: EditorView, target: Element | null): HTMLTableCellElement | null {
  if (!target || target.closest(INTERACTIVE_DESCENDANT_SELECTOR)) return null;
  const cellEl = target.closest("td, th");
  if (!(cellEl instanceof HTMLTableCellElement) || !view.dom.contains(cellEl)) return null;
  return cellEl;
}

function isDirectTextHitInCell(ctx: CellHitContext, target: Element | null, event: MouseEvent): boolean {
  if (target === ctx.cellEl) return false;
  const hit = ctx.view.posAtCoords({ left: event.clientX, top: event.clientY });
  return Boolean(hit && hit.pos >= ctx.meta.start && hit.pos <= ctx.meta.end);
}

function findCellUnderPoint(
  tableEl: HTMLTableElement,
  clientX: number,
  clientY: number,
): HTMLTableCellElement | null {
  const el = document.elementFromPoint(clientX, clientY);
  const cell = el?.closest("td, th");
  if (!(cell instanceof HTMLTableCellElement) || cell.closest("table") !== tableEl) return null;
  return cell;
}

function startEmptyAreaCellDrag(params: EmptyAreaDragParams) {
  const { view, tableEl, anchorCellEl, anchorCellPos, onCleanup } = params;
  const abort = new AbortController();
  onCleanup(abort);
  let lastHeadEl: HTMLTableCellElement = anchorCellEl;
  let crossedCells = false;

  const stop = () => abort.abort();
  const handleMove = (event: MouseEvent) => {
    if ((event.buttons & 1) !== 1 || view.isDestroyed) return stop();
    const headEl = findCellUnderPoint(tableEl, event.clientX, event.clientY);
    if (!headEl || headEl === lastHeadEl) return;
    if (!crossedCells && headEl === anchorCellEl) return;
    const headMeta = resolveCellDocMeta(view, headEl);
    if (!headMeta) return;
    crossedCells = true;
    lastHeadEl = headEl;
    try {
      const selection = CellSelection.create(view.state.doc, anchorCellPos, headMeta.cellPos);
      view.dispatch(view.state.tr.setSelection(selection));
    } catch {
      stop();
    }
  };

  globalThis.addEventListener("mousemove", handleMove, { signal: abort.signal, passive: true });
  globalThis.addEventListener("mouseup", stop, { signal: abort.signal, once: true });
  globalThis.addEventListener("blur", stop, { signal: abort.signal, once: true });
}

export const TableResizeGuard = Extension.create({
  name: "spaceTableResizeGuard",
  priority: 200,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: TABLE_RESIZE_GUARD_KEY,
        props: {
          handleDOMEvents: {
            mousemove(view, event) {
              if (event.buttons === 0) return false;
              const resizeState = columnResizingPluginKey.getState(view.state);
              if (resizeState?.dragging) return false;
              if (resizeState && resizeState.activeHandle !== -1) {
                view.dispatch(view.state.tr.setMeta(columnResizingPluginKey, { setHandle: -1 }));
              }
              return true;
            },
          },
        },
      }),
    ];
  },
});

export const TableCellClickGuard = Extension.create({
  name: "spaceTableCellClickGuard",
  priority: 50,
  addProseMirrorPlugins() {
    let activeDrag: AbortController | null = null;
    const clearDrag = () => {
      activeDrag?.abort();
      activeDrag = null;
    };

    return [
      new Plugin({
        key: TABLE_CELL_CLICK_GUARD_KEY,
        view() {
          return { destroy: clearDrag };
        },
        props: {
          handleDOMEvents: {
            mousedown(view, event) {
              clearDrag();
              if (!canGuardMouseDown(view, event)) return false;
              const target = event.target instanceof Element ? event.target : null;
              const cellEl = findGuardedCell(view, target);
              const tableEl = cellEl?.closest("table");
              if (!cellEl || !(tableEl instanceof HTMLTableElement)) return false;

              const meta = resolveCellDocMeta(view, cellEl);
              if (!meta) return false;
              const hitCtx: CellHitContext = { view, cellEl, meta };
              if (isDirectTextHitInCell(hitCtx, target, event)) return false;

              const { pos, bias } = resolveTargetPosInCell(hitCtx, event);
              const nextSelection = TextSelection.near(view.state.doc.resolve(pos), bias);
              if (nextSelection.from < meta.start || nextSelection.to > meta.end) return false;

              event.preventDefault();
              view.focus();
              view.dispatch(view.state.tr.setSelection(nextSelection));
              startEmptyAreaCellDrag({
                view,
                tableEl,
                anchorCellEl: cellEl,
                anchorCellPos: meta.cellPos,
                onCleanup: (abort) => {
                  activeDrag = abort;
                },
              });
              return true;
            },
          },
        },
      }),
    ];
  },
});
