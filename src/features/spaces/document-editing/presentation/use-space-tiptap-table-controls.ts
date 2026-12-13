import type { Editor } from "@tiptap/vue-3";
import { useEventListener, useRafFn, useTimeoutFn } from "@vueuse/core";
import { onBeforeUnmount, shallowRef, watch } from "vue";

import { readSelectedCellStyle, type SelectedCellStyle } from "../table-cell-actions";
import { moveTableColumnTo, moveTableRowTo, selectTableColumn, selectTableRow } from "../table-operations";
import { createTableControlActions } from "./table-control-actions";
import { measureTableGeometry, type TableControlGeometry } from "./table-geometry";
import { useTableReorderDrag } from "./table-reorder-drag";

type TableMenuKind = "row" | "col" | "cells";
type TableEdgeKind = "row" | "col";

export interface TableMenuAnchor {
  readonly kind: TableMenuKind;
  readonly left: number;
  readonly top: number;
  readonly anchorBottom: number;
}

const HOVER_BRIDGE_PX = 24;
const HIDE_DELAY_MS = 140;

function resolveSelectionCell(editor: Editor): HTMLTableCellElement | null {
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

function isPointerNearTable(event: PointerEvent, host: HTMLElement | null, geo: TableControlGeometry | null): boolean {
  if (!host || !geo) return false;
  const hostRect = host.getBoundingClientRect();
  const x = event.clientX - hostRect.left;
  const y = event.clientY - hostRect.top;
  const { left, top, width, height } = geo.tableRect;
  return (
    x >= left - HOVER_BRIDGE_PX &&
    x <= left + width + HOVER_BRIDGE_PX &&
    y >= top - HOVER_BRIDGE_PX &&
    y <= top + height + HOVER_BRIDGE_PX
  );
}

export function useSpaceTiptapTableControls(getEditor: () => Editor, getHost: () => HTMLElement | null) {
  const geometry = shallowRef<TableControlGeometry | null>(null);
  const hoverVisible = shallowRef(false);
  const hoveredEdge = shallowRef<TableEdgeKind | null>(null);
  const resizing = shallowRef(false);
  const selectingCells = shallowRef(false);
  const menu = shallowRef<TableMenuAnchor | null>(null);
  const selectedStyle = shallowRef<SelectedCellStyle>({ tone: null, align: null });
  let activeTableEl: HTMLTableElement | null = null;
  let hoverTableEl: HTMLTableElement | null = null;
  let hoverCellEl: HTMLTableCellElement | null = null;
  let focusedCellEl: HTMLTableCellElement | null = null;
  let activeWrapperEl: HTMLElement | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let needsSelectionSync = false;

  const runRaf = useRafFn(
    () => {
      if (resizing.value) return;
      const syncSel = needsSelectionSync;
      needsSelectionSync = false;
      if (syncSel) syncSelectionState();
      else remeasureActive();
    },
    { immediate: false, once: true },
  );
  const scheduleSelectionSync = () => {
    needsSelectionSync = true;
    runRaf.resume();
  };
  const scheduleRemeasure = () => {
    if (!resizing.value) runRaf.resume();
  };

  function bindTableObservers(tableEl: HTMLTableElement | null) {
    const wrapper = (tableEl?.closest(".tableWrapper") as HTMLElement | null) ?? null;
    if (wrapper !== activeWrapperEl) {
      activeWrapperEl?.removeEventListener("scroll", scheduleRemeasure);
      activeWrapperEl = wrapper;
      activeWrapperEl?.addEventListener("scroll", scheduleRemeasure, { passive: true });
    }
    if (typeof ResizeObserver === "undefined") return;
    resizeObserver?.disconnect();
    resizeObserver = tableEl ? new ResizeObserver(scheduleRemeasure) : null;
    if (tableEl) resizeObserver?.observe(tableEl);
  }

  function remeasureActive() {
    if (resizing.value) return;
    const editor = getEditor();
    const host = getHost();
    const tableEl = hoverTableEl ?? ((focusedCellEl?.closest("table") as HTMLTableElement | null) ?? null);
    if (!host || !tableEl || !editor.isEditable || editor.isDestroyed) {
      activeTableEl = null;
      bindTableObservers(null);
      geometry.value = null;
      return;
    }
    if (tableEl !== activeTableEl) bindTableObservers(tableEl);
    activeTableEl = tableEl;
    geometry.value = measureTableGeometry(editor, host, tableEl, hoverVisible.value ? hoverCellEl : null, focusedCellEl);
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

  function openMenu(kind: TableMenuKind, anchorRect: DOMRect) {
    if (menu.value?.kind === kind) return closeMenu();
    const geo = geometry.value;
    if (kind === "row" && geo?.row) selectTableRow(getEditor(), geo.tablePos, geo.row.index);
    if (kind === "col" && geo?.col) selectTableColumn(getEditor(), geo.tablePos, geo.col.index);
    selectedStyle.value = readSelectedCellStyle(getEditor());
    menu.value = {
      kind,
      left: kind === "col" ? anchorRect.left : anchorRect.right + 8,
      top: kind === "col" ? anchorRect.bottom + 6 : anchorRect.top,
      anchorBottom: anchorRect.top - 6,
    };
  }

  function runAndSync(action: () => void) {
    action();
    closeMenu();
    scheduleSelectionSync();
  }

  const reorder = useTableReorderDrag({
    onClick: (axis, rect) => openMenu(axis, rect),
    onReorder: (axis, from, to) => {
      const geo = geometry.value;
      if (!geo) return;
      runAndSync(() =>
        axis === "row" ? moveTableRowTo(getEditor(), geo.tablePos, from, to) : moveTableColumnTo(getEditor(), geo.tablePos, from, to),
      );
    },
  });

  function finishPointerInteraction() {
    if (selectingCells.value) selectingCells.value = false;
    if (!resizing.value) return;
    resizing.value = false;
    scheduleSelectionSync();
  }

  function handlePointerDown(event: PointerEvent) {
    if (getEditor().view.dom.classList.contains("resize-cursor")) {
      resizing.value = true;
      closeMenu();
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (event.button === 0 && target?.closest(".tableWrapper td, .tableWrapper th")) {
      selectingCells.value = true;
    }
  }

  function activateTableHover(table: HTMLTableElement, cell: HTMLTableCellElement | null) {
    cancelHide();
    const nextCell = cell ?? hoverCellEl;
    if (hoverVisible.value && hoveredEdge.value === null && hoverTableEl === table && hoverCellEl === nextCell) return;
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
    const cell = target?.closest(".tableWrapper td, .tableWrapper th") as HTMLTableCellElement | null;
    const table = (cell?.closest("table") ?? target?.closest(".tableWrapper table")) as HTMLTableElement | null;
    if (table) return activateTableHover(table, cell);
    if (hoverVisible.value && isPointerNearTable(event, getHost(), geometry.value)) cancelHide();
    else startHideIfHovering();
  }

  function handlePointerMove(event: PointerEvent) {
    if (resizing.value || selectingCells.value || event.buttons !== 0 || menu.value || reorder.indicator.value) return;
    updateHoverFromTarget(event.target instanceof Element ? event.target : null, event);
  }

  useEventListener(getHost, "pointerdown", handlePointerDown, { passive: true });
  useEventListener(getHost, "pointermove", handlePointerMove, { passive: true });
  useEventListener(getHost, "pointerleave", startHideIfHovering, { passive: true });
  useEventListener(globalThis.window, "pointerup", finishPointerInteraction, { passive: true });
  useEventListener(globalThis.window, "pointercancel", finishPointerInteraction, { passive: true });
  useEventListener(globalThis.window, "resize", scheduleRemeasure, { passive: true });
  onBeforeUnmount(() => bindTableObservers(null));

  watch(
    () => getEditor(),
    (editor, _prev, cleanup) => {
      const onTx = ({ transaction }: { transaction: { docChanged: boolean; selectionSet: boolean } }) => {
        if (!resizing.value && (transaction.docChanged || transaction.selectionSet)) scheduleSelectionSync();
      };
      const onBlur = () => {
        if (menu.value) return;
        focusedCellEl = null;
        scheduleRemeasure();
      };
      editor.on("transaction", onTx);
      editor.on("blur", onBlur);
      cleanup(() => {
        editor.off("transaction", onTx);
        editor.off("blur", onBlur);
      });
    },
    { immediate: true },
  );

  return {
    geometry,
    hoverVisible,
    hoveredEdge,
    resizing,
    selectingCells,
    menu,
    selectedStyle,
    dragIndicator: reorder.indicator,
    cancelHide,
    closeMenu,
    startRowHandle: (e: PointerEvent) => geometry.value?.row && reorder.start(e, "row", geometry.value.row.index, activeTableEl, getHost()),
    startColHandle: (e: PointerEvent) => geometry.value?.col && reorder.start(e, "col", geometry.value.col.index, activeTableEl, getHost()),
    openCellsMenu: (rect: DOMRect) => openMenu("cells", rect),
    ...createTableControlActions(getEditor, () => geometry.value, runAndSync),
  };
}
