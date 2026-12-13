import { computed, watch } from "vue";

import { usePointerDrag, type ViewportPoint } from "../../../../shared/ui/use-pointer-drag";

interface TableReorderIndicator {
  readonly axis: "row" | "col";
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface ReorderDragItem {
  readonly axis: "row" | "col";
  readonly fromIndex: number;
  readonly anchorRect: DOMRect;
  readonly tableEl: HTMLTableElement;
  readonly hostEl: HTMLElement;
}

interface ReorderDropTarget {
  readonly insertBeforeIndex: number;
  readonly indicator: TableReorderIndicator;
}

function computeRowDropTarget(
  tableEl: HTMLTableElement,
  hostRect: DOMRect,
  clientY: number,
): ReorderDropTarget | undefined {
  const rows = Array.from(tableEl.rows);
  if (!rows.length) return undefined;
  const tableRect = (tableEl.closest(".tableWrapper") ?? tableEl).getBoundingClientRect();
  for (let i = 0; i < rows.length; i += 1) {
    const rect = rows[i]!.getBoundingClientRect();
    if (clientY <= rect.top + rect.height / 2) {
      return {
        insertBeforeIndex: i,
        indicator: {
          axis: "row",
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
      axis: "row",
      left: Math.round(tableRect.left - hostRect.left),
      top: Math.round(lastRect.bottom - hostRect.top - 1),
      width: Math.round(tableRect.width),
      height: 2,
    },
  };
}

function computeColDropTarget(
  tableEl: HTMLTableElement,
  hostRect: DOMRect,
  clientX: number,
): ReorderDropTarget | undefined {
  const firstRow = tableEl.rows[0];
  if (!firstRow) return undefined;
  const cells = Array.from(firstRow.cells);
  if (!cells.length) return undefined;
  const tableRect = (tableEl.closest(".tableWrapper") ?? tableEl).getBoundingClientRect();
  for (let i = 0; i < cells.length; i += 1) {
    const rect = cells[i]!.getBoundingClientRect();
    if (clientX <= rect.left + rect.width / 2) {
      return {
        insertBeforeIndex: i,
        indicator: {
          axis: "col",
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
      axis: "col",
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
  readonly onClick: (axis: "row" | "col", index: number, anchorRect: DOMRect) => void;
  readonly onDragStart?: (axis: "row" | "col", fromIndex: number) => void;
  readonly onReorder: (axis: "row" | "col", fromIndex: number, toIndex: number) => void;
}) {
  let pendingItem: ReorderDragItem | null = null;

  const { drag, start: startPointerDrag } = usePointerDrag<ReorderDragItem, ReorderDropTarget>({
    targetAt(point: ViewportPoint) {
      if (!pendingItem) return undefined;
      const hostRect = pendingItem.hostEl.getBoundingClientRect();
      return pendingItem.axis === "row"
        ? computeRowDropTarget(pendingItem.tableEl, hostRect, point.y)
        : computeColDropTarget(pendingItem.tableEl, hostRect, point.x);
    },
    drop(item, target) {
      pendingItem = null;
      const toIndex = resolveTargetIndexAfterRemove(item.fromIndex, target.insertBeforeIndex);
      if (toIndex !== item.fromIndex) {
        callbacks.onReorder(item.axis, item.fromIndex, toIndex);
      } else {
        callbacks.onClick(item.axis, item.fromIndex, item.anchorRect);
      }
    },
    tap() {
      const item = pendingItem;
      pendingItem = null;
      if (item) callbacks.onClick(item.axis, item.fromIndex, item.anchorRect);
    },
  });

  watch(
    () => Boolean(drag.value),
    (active) => {
      if (active && drag.value) callbacks.onDragStart?.(drag.value.item.axis, drag.value.item.fromIndex);
      if (!active) pendingItem = null;
    },
  );

  const indicator = computed(() => drag.value?.target?.indicator ?? null);

  function start(
    event: MouseEvent,
    params: {
      readonly axis: "row" | "col";
      readonly fromIndex: number;
      readonly tableEl: HTMLTableElement | null;
      readonly hostEl: HTMLElement | null;
    },
  ) {
    const { axis, fromIndex, tableEl, hostEl } = params;
    if (event.button !== 0 || !tableEl || !hostEl) return;
    const el = event.currentTarget as HTMLElement | null;
    if (!el) return;
    pendingItem = { axis, fromIndex, anchorRect: el.getBoundingClientRect(), tableEl, hostEl };
    startPointerDrag(event, pendingItem);
  }

  return { indicator, start };
}
