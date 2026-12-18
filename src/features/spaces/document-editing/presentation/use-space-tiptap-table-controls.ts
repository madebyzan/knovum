import type { Editor } from "@tiptap/vue-3";
import { useEventListener, useRafFn, useResizeObserver, useTimeoutFn } from "@vueuse/core";
import { shallowRef, watch } from "vue";

import { readSelectedCellStyle, type SelectedCellStyle } from "../table-cell-actions";
import { moveTableColumnTo, moveTableRowTo, selectTableColumn, selectTableRow } from "../table-operations";
import { createTableControlActions } from "./table-control-actions";
import { resolveActiveTableElement, resolveHoveredTable, resolveSelectionCell } from "./table-dom-targets";
import {
  isPointerNearTable,
  isSameTableGeometry,
  measureTableGeometry,
  type TableControlGeometry,
} from "./table-geometry";
import { useTableReorderDrag } from "./table-reorder-drag";

type TableMenuKind = "row" | "col" | "cells";
type TableAxis = "row" | "col";

export interface TableMenuAnchor {
  readonly kind: TableMenuKind;
  readonly index?: number;
  readonly anchorRect: DOMRect;
}

const HIDE_DELAY_MS = 160;
const DRAG_SELECT_THRESHOLD_PX = 4;

export function useSpaceTiptapTableControls(getEditor: () => Editor, getHost: () => HTMLElement | null) {
  const geometry = shallowRef<TableControlGeometry | null>(null);
  const hoverVisible = shallowRef(false);
  const hoveredEdge = shallowRef<TableAxis | null>(null);
  const hoveredHandle = shallowRef<TableAxis | null>(null);
  const resizing = shallowRef(false);
  const selectingCells = shallowRef(false);
  const menu = shallowRef<TableMenuAnchor | null>(null);
  const selectedStyle = shallowRef<SelectedCellStyle>({ tone: null, align: null });
  const activeTableRef = shallowRef<HTMLTableElement | null>(null);
  const activeWrapperRef = shallowRef<HTMLElement | null>(null);
  let hoverTableEl: HTMLTableElement | null = null;
  let hoverCellEl: HTMLTableCellElement | null = null;
  let focusedCellEl: HTMLTableCellElement | null = null;
  let cellDragOrigin: { readonly x: number; readonly y: number } | null = null;

  const runRemeasure = useRafFn(() => !resizing.value && remeasureActive(), { immediate: false, once: true });
  const scheduleRemeasure = () => {
    if (!resizing.value) runRemeasure.resume();
  };

  useResizeObserver(activeTableRef, scheduleRemeasure);
  useEventListener(activeWrapperRef, "scroll", scheduleRemeasure, { passive: true });

  function clearActiveTable() {
    activeTableRef.value = null;
    activeWrapperRef.value = null;
    if (geometry.value !== null) geometry.value = null;
  }

  function remeasureActive() {
    if (resizing.value) return;
    const editor = getEditor();
    const host = getHost();
    const tableEl = resolveActiveTableElement(hoverTableEl, focusedCellEl);
    if (!host || !tableEl || !editor.isEditable || editor.isDestroyed) return clearActiveTable();
    if (tableEl !== activeTableRef.value) {
      activeTableRef.value = tableEl;
      activeWrapperRef.value = tableEl.closest<HTMLElement>(".tableWrapper");
    }
    const hoverCell = hoverVisible.value ? hoverCellEl : null;
    const next = measureTableGeometry({ editor, host, tableEl, hoverCellEl: hoverCell, focusedCellEl });
    if (!isSameTableGeometry(geometry.value, next)) geometry.value = next;
  }

  function syncSelectionState() {
    const editor = getEditor();
    if (editor.isDestroyed || !editor.isEditable || !editor.isActive("table")) {
      focusedCellEl = null;
      if (!hoverVisible.value) closeMenu();
    } else {
      focusedCellEl = resolveSelectionCell(editor);
      selectedStyle.value = readSelectedCellStyle(editor);
    }
    remeasureActive();
  }

  const hideTimeout = useTimeoutFn(
    () => {
      if (menu.value?.kind === "row" || menu.value?.kind === "col") return;
      hoverVisible.value = false;
      hoveredEdge.value = null;
      hoveredHandle.value = null;
      hoverTableEl = null;
      hoverCellEl = null;
      remeasureActive();
    },
    HIDE_DELAY_MS,
    { immediate: false },
  );
  const cancelHide = () => hideTimeout.stop();
  const closeMenu = () => {
    menu.value = null;
  };
  const startHideIfHovering = () => {
    if (hoverVisible.value && !hideTimeout.isPending.value) hideTimeout.start();
  };

  function selectAxis(axis: TableAxis, index: number) {
    const geo = geometry.value;
    if (!geo) return;
    if (axis === "row") selectTableRow(getEditor(), geo.tablePos, index);
    else selectTableColumn(getEditor(), geo.tablePos, index);
  }

  function selectMenuAxis(kind: TableMenuKind, index?: number) {
    const geo = geometry.value;
    if (!geo || kind === "cells") return;
    const anchor = kind === "row" ? geo.row : geo.col;
    if (anchor) selectAxis(kind, index ?? anchor.index);
  }

  function openMenu(kind: TableMenuKind, anchorRect: DOMRect, index?: number) {
    if (menu.value?.kind === kind && menu.value.index === index) return closeMenu();
    selectMenuAxis(kind, index);
    selectedStyle.value = readSelectedCellStyle(getEditor());
    menu.value = index === undefined ? { kind, anchorRect } : { kind, index, anchorRect };
  }

  function executeTableEdit(action: () => void) {
    action();
    closeMenu();
    syncSelectionState();
  }

  const reorder = useTableReorderDrag({
    onClick: (axis, index, rect) => openMenu(axis, rect, index),
    onDragStart: selectAxis,
    onReorder: (axis, from, to) => {
      const geo = geometry.value;
      if (!geo) return;
      const move = axis === "row" ? moveTableRowTo : moveTableColumnTo;
      executeTableEdit(() => move(getEditor(), geo.tablePos, from, to));
    },
  });

  function finishPointerInteraction() {
    cellDragOrigin = null;
    if (selectingCells.value) selectingCells.value = false;
    if (!resizing.value) return;
    resizing.value = false;
    syncSelectionState();
  }

  function handlePointerDown(event: PointerEvent) {
    if (getEditor().view.dom.classList.contains("resize-cursor")) {
      resizing.value = true;
      return closeMenu();
    }
    const target = event.target instanceof Element ? event.target : null;
    if (event.button === 0 && target?.closest(".tableWrapper td, .tableWrapper th")) {
      cellDragOrigin = { x: event.clientX, y: event.clientY };
    }
  }

  function activateTableHover(table: HTMLTableElement, cell: HTMLTableCellElement | null) {
    cancelHide();
    const nextCell = cell ?? hoverCellEl;
    if (
      hoverVisible.value &&
      hoveredEdge.value === null &&
      hoverTableEl === table &&
      hoverCellEl === nextCell
    )
      return;
    hoveredEdge.value = null;
    hoverVisible.value = true;
    hoverTableEl = table;
    hoverCellEl = nextCell;
    scheduleRemeasure();
  }

  function updateHoverFromTarget(target: Element | null, event: PointerEvent) {
    const edgeEl = target?.closest<HTMLElement>("[data-table-edge]");
    if (edgeEl) {
      hoveredEdge.value = edgeEl.dataset.tableEdge === "col" ? "col" : "row";
      return cancelHide();
    }
    if (target?.closest("[data-table-control]")) return cancelHide();
    const { table, cell } = resolveHoveredTable(target);
    if (table) return activateTableHover(table, cell);
    if (hoverVisible.value && isPointerNearTable(event, getHost(), geometry.value)) cancelHide();
    else startHideIfHovering();
  }

  function maybeTrackCellDrag(event: PointerEvent): boolean {
    if (!cellDragOrigin || (event.buttons & 1) !== 1) return false;
    const dist = Math.hypot(event.clientX - cellDragOrigin.x, event.clientY - cellDragOrigin.y);
    if (!selectingCells.value && dist >= DRAG_SELECT_THRESHOLD_PX) {
      selectingCells.value = true;
      hoveredHandle.value = null;
    }
    return true;
  }

  function handlePointerMove(event: PointerEvent) {
    if (maybeTrackCellDrag(event)) return;
    if (resizing.value || event.buttons !== 0 || menu.value || reorder.indicator.value) return;
    updateHoverFromTarget(event.target instanceof Element ? event.target : null, event);
  }

  useEventListener(getHost, "pointerdown", handlePointerDown, { passive: true });
  useEventListener(getHost, "pointermove", handlePointerMove, { passive: true });
  useEventListener(getHost, "pointerleave", startHideIfHovering, { passive: true });
  useEventListener(globalThis.window, "pointerup", finishPointerInteraction, { passive: true });
  useEventListener(globalThis.window, "pointercancel", finishPointerInteraction, { passive: true });
  useEventListener(globalThis.window, "resize", scheduleRemeasure, { passive: true });

  function onEditorTransaction({
    transaction,
  }: {
    transaction: { docChanged: boolean; selectionSet: boolean };
  }) {
    if (!resizing.value && (transaction.selectionSet || (transaction.docChanged && !focusedCellEl))) {
      syncSelectionState();
    }
  }

  function onEditorBlur() {
    if (menu.value) return;
    focusedCellEl = null;
    scheduleRemeasure();
  }

  watch(
    () => getEditor(),
    (editor, _prev, cleanup) => {
      editor.on("transaction", onEditorTransaction);
      editor.on("blur", onEditorBlur);
      cleanup(() => {
        editor.off("transaction", onEditorTransaction);
        editor.off("blur", onEditorBlur);
      });
    },
    { immediate: true },
  );

  function startHandle(axis: TableAxis, event: MouseEvent) {
    const anchor = axis === "row" ? geometry.value?.row : geometry.value?.col;
    if (!anchor) return;
    reorder.start(event, { axis, fromIndex: anchor.index, tableEl: activeTableRef.value, hostEl: getHost() });
  }

  return {
    geometry,
    hoverVisible,
    hoveredEdge,
    hoveredHandle,
    resizing,
    selectingCells,
    menu,
    selectedStyle,
    dragIndicator: reorder.indicator,
    cancelHide,
    closeMenu,
    setHoveredHandle: (axis: TableAxis | null) => {
      hoveredHandle.value = axis;
      if (axis) cancelHide();
    },
    startRowHandle: (e: MouseEvent) => startHandle("row", e),
    startColHandle: (e: MouseEvent) => startHandle("col", e),
    openCellsMenu: (rect: DOMRect) => openMenu("cells", rect),
    ...createTableControlActions(getEditor, () => geometry.value, executeTableEdit),
  };
}
