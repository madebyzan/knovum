import { onBeforeUnmount, shallowRef } from "vue";

interface TableReorderIndicator {
  readonly axis: "row" | "col";
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface ReorderSession {
  readonly axis: "row" | "col";
  readonly fromIndex: number;
  readonly startX: number;
  readonly startY: number;
  readonly anchorRect: DOMRect;
  readonly tableEl: HTMLTableElement;
  readonly hostEl: HTMLElement;
  dragging: boolean;
  insertBeforeIndex: number;
}

const DRAG_THRESHOLD_PX = 4;

function computeRowDropTarget(tableEl: HTMLTableElement, hostRect: DOMRect, clientY: number) {
  const rows = Array.from(tableEl.rows);
  if (!rows.length) return null;
  const tableRect = (tableEl.closest(".tableWrapper") ?? tableEl).getBoundingClientRect();
  for (let i = 0; i < rows.length; i += 1) {
    const rect = rows[i]!.getBoundingClientRect();
    if (clientY <= rect.top + rect.height / 2) {
      return {
        insertBeforeIndex: i,
        indicator: {
          axis: "row" as const,
          left: Math.round(tableRect.left - hostRect.left),
          top: Math.round(rect.top - hostRect.top - 1),
          width: Math.round(tableRect.width),
          height: 2,
        },
      };
    }
  }
  const lastRect = rows[rows.length - 1]!.getBoundingClientRect();
  return {
    insertBeforeIndex: rows.length,
    indicator: {
      axis: "row" as const,
      left: Math.round(tableRect.left - hostRect.left),
      top: Math.round(lastRect.bottom - hostRect.top - 1),
      width: Math.round(tableRect.width),
      height: 2,
    },
  };
}

function computeColDropTarget(tableEl: HTMLTableElement, hostRect: DOMRect, clientX: number) {
  const firstRow = tableEl.rows[0];
  if (!firstRow) return null;
  const cells = Array.from(firstRow.cells);
  if (!cells.length) return null;
  const tableRect = (tableEl.closest(".tableWrapper") ?? tableEl).getBoundingClientRect();
  for (let i = 0; i < cells.length; i += 1) {
    const rect = cells[i]!.getBoundingClientRect();
    if (clientX <= rect.left + rect.width / 2) {
      return {
        insertBeforeIndex: i,
        indicator: {
          axis: "col" as const,
          left: Math.round(rect.left - hostRect.left - 1),
          top: Math.round(tableRect.top - hostRect.top),
          width: 2,
          height: Math.round(tableRect.height),
        },
      };
    }
  }
  const lastRect = cells[cells.length - 1]!.getBoundingClientRect();
  return {
    insertBeforeIndex: cells.length,
    indicator: {
      axis: "col" as const,
      left: Math.round(lastRect.right - hostRect.left - 1),
      top: Math.round(tableRect.top - hostRect.top),
      width: 2,
      height: Math.round(tableRect.height),
    },
  };
}

function resolveTargetIndexAfterRemove(fromIndex: number, insertBeforeIndex: number): number {
  return insertBeforeIndex > fromIndex ? insertBeforeIndex - 1 : insertBeforeIndex;
}

export function useTableReorderDrag(callbacks: {
  readonly onClick: (axis: "row" | "col", anchorRect: DOMRect) => void;
  readonly onDragStart?: (axis: "row" | "col", fromIndex: number) => void;
  readonly onReorder: (axis: "row" | "col", fromIndex: number, toIndex: number) => void;
}) {
  const indicator = shallowRef<TableReorderIndicator | null>(null);
  let session: ReorderSession | null = null;

  function cleanup() {
    globalThis.removeEventListener("pointermove", onPointerMove);
    globalThis.removeEventListener("pointerup", onPointerUp);
    globalThis.removeEventListener("pointercancel", cleanup);
    session = null;
    indicator.value = null;
  }

  function onPointerMove(event: PointerEvent) {
    if (!session) return;
    const moved = Math.hypot(event.clientX - session.startX, event.clientY - session.startY);
    if (!session.dragging && moved >= DRAG_THRESHOLD_PX) {
      session.dragging = true;
      callbacks.onDragStart?.(session.axis, session.fromIndex);
    }
    if (!session.dragging) return;
    const hostRect = session.hostEl.getBoundingClientRect();
    const hit =
      session.axis === "row"
        ? computeRowDropTarget(session.tableEl, hostRect, event.clientY)
        : computeColDropTarget(session.tableEl, hostRect, event.clientX);
    if (!hit) return;
    session.insertBeforeIndex = hit.insertBeforeIndex;
    indicator.value = hit.indicator;
  }

  function onPointerUp() {
    if (!session) return;
    const current = session;
    cleanup();
    if (current.dragging) {
      const toIndex = resolveTargetIndexAfterRemove(current.fromIndex, current.insertBeforeIndex);
      if (toIndex !== current.fromIndex) {
        callbacks.onReorder(current.axis, current.fromIndex, toIndex);
      }
      return;
    }
    callbacks.onClick(current.axis, current.anchorRect);
  }

  function start(
    event: PointerEvent,
    axis: "row" | "col",
    fromIndex: number,
    tableEl: HTMLTableElement | null,
    hostEl: HTMLElement | null,
  ) {
    if (event.button !== 0 || !tableEl || !hostEl) return;
    const el = event.currentTarget as HTMLElement | null;
    if (!el) return;
    event.preventDefault();
    cleanup();
    session = {
      axis,
      fromIndex,
      startX: event.clientX,
      startY: event.clientY,
      anchorRect: el.getBoundingClientRect(),
      tableEl,
      hostEl,
      dragging: false,
      insertBeforeIndex: fromIndex,
    };
    globalThis.addEventListener("pointermove", onPointerMove, { passive: true });
    globalThis.addEventListener("pointerup", onPointerUp);
    globalThis.addEventListener("pointercancel", cleanup);
  }

  onBeforeUnmount(cleanup);
  return { indicator, start };
}
