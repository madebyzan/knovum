import type { Editor } from "@tiptap/vue-3";
import { useEventListener, useRafFn, useTimeoutFn } from "@vueuse/core";
import { onBeforeUnmount, shallowRef, watch } from "vue";

import type { TableCellAlignment, TableCellTone } from "../../rich-text/tiptap-table-schema";
import {
  applyTableCellAlignment,
  applyTableCellTone,
  clearTableCells,
  readSelectedCellStyle,
  type SelectedCellStyle,
} from "../table-cell-actions";
import {
  duplicateTableColumn,
  duplicateTableRow,
  moveTableColumnBy,
  moveTableColumnTo,
  moveTableRowBy,
  moveTableRowTo,
  selectTableColumn,
  selectTableRow,
  sortTableColumn,
  sortTableRow,
  type SortDirection,
} from "../table-operations";
import { measureTableGeometry, type TableControlGeometry } from "./table-geometry";
import { useTableReorderDrag } from "./table-reorder-drag";

type TableMenuKind = "row" | "col" | "cells";

export interface TableMenuAnchor {
  readonly kind: TableMenuKind;
  readonly left: number;
  readonly top: number;
  readonly anchorBottom: number;
}

const HOVER_BRIDGE_PX = 28;
const HIDE_DELAY_MS = 140;

function resolveSelectionCell(editor: Editor): HTMLTableCellElement | null {
  try {
    const dom = editor.view.domAtPos(editor.state.selection.from).node;
    const el = dom instanceof Element ? dom : dom.parentElement;
    return (el?.closest("td, th") as HTMLTableCellElement | null) ?? null;
  } catch {
    return null;
  }
}

function isPointerNearTable(event: PointerEvent, host: HTMLElement, geo: TableControlGeometry): boolean {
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
  const menu = shallowRef<TableMenuAnchor | null>(null);
  const selectedStyle = shallowRef<SelectedCellStyle>({ tone: null, align: null });
  let activeTableEl: HTMLTableElement | null = null;
  let hoverTableEl: HTMLTableElement | null = null;
  let hoverCellEl: HTMLTableCellElement | null = null;
  let focusedCellEl: HTMLTableCellElement | null = null;
  let activeWrapperEl: HTMLElement | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let pendingTask: (() => void) | undefined;

  const runRaf = useRafFn(
    () => {
      const task = pendingTask;
      pendingTask = undefined;
      task?.();
    },
    { immediate: false, once: true },
  );
  const scheduleRun = (task: () => void) => {
    pendingTask = task;
    runRaf.resume();
  };
  const onWrapperScroll = () => scheduleRun(remeasureActive);

  function bindTableObservers(tableEl: HTMLTableElement | null) {
    const wrapper = (tableEl?.closest(".tableWrapper") as HTMLElement | null) ?? null;
    if (wrapper !== activeWrapperEl) {
      activeWrapperEl?.removeEventListener("scroll", onWrapperScroll);
      activeWrapperEl = wrapper;
      activeWrapperEl?.addEventListener("scroll", onWrapperScroll, { passive: true });
    }
    if (typeof ResizeObserver === "undefined") return;
    resizeObserver?.disconnect();
    resizeObserver = tableEl ? new ResizeObserver(() => scheduleRun(remeasureActive)) : null;
    if (tableEl) resizeObserver?.observe(tableEl);
  }

  function remeasureActive() {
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
    selectedStyle.value = readSelectedCellStyle(editor);
  }

  function syncSelectionState() {
    const editor = getEditor();
    if (editor.isDestroyed || !editor.isEditable || !editor.isActive("table")) {
      focusedCellEl = null;
      if (!hoverVisible.value) closeMenu();
    } else {
      focusedCellEl = resolveSelectionCell(editor);
    }
    remeasureActive();
  }

  const hideTimeout = useTimeoutFn(
    () => {
      if (menu.value?.kind === "row" || menu.value?.kind === "col") return;
      hoverVisible.value = false;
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
    scheduleRun(syncSelectionState);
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

  function handlePointerMove(event: PointerEvent) {
    if (event.buttons !== 0 || menu.value || reorder.indicator.value) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("[data-table-control]")) return cancelHide();
    const cell = target?.closest(".tableWrapper td, .tableWrapper th") as HTMLTableCellElement | null;
    const table = (cell?.closest("table") ?? target?.closest(".tableWrapper table")) as HTMLTableElement | null;
    if (table) {
      cancelHide();
      hoverVisible.value = true;
      hoverTableEl = table;
      hoverCellEl = cell ?? hoverCellEl;
      return scheduleRun(remeasureActive);
    }
    const host = getHost();
    if (hoverVisible.value && host && geometry.value && isPointerNearTable(event, host, geometry.value)) cancelHide();
    else startHideIfHovering();
  }

  useEventListener(getHost, "pointermove", handlePointerMove, { passive: true });
  useEventListener(globalThis.window, "resize", () => scheduleRun(remeasureActive), { passive: true });
  useEventListener(getHost, "pointerleave", startHideIfHovering, { passive: true });
  onBeforeUnmount(() => bindTableObservers(null));

  watch(
    () => getEditor(),
    (editor, _prev, cleanup) => {
      const onTx = ({ transaction }: { transaction: { docChanged: boolean; selectionSet: boolean } }) => {
        if (transaction.docChanged || transaction.selectionSet) scheduleRun(syncSelectionState);
      };
      const onBlur = () => {
        if (menu.value) return;
        focusedCellEl = null;
        scheduleRun(remeasureActive);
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
    menu,
    selectedStyle,
    dragIndicator: reorder.indicator,
    cancelHide,
    closeMenu,
    startRowHandle: (e: PointerEvent) => geometry.value?.row && reorder.start(e, "row", geometry.value.row.index, activeTableEl, getHost()),
    startColHandle: (e: PointerEvent) => geometry.value?.col && reorder.start(e, "col", geometry.value.col.index, activeTableEl, getHost()),
    openCellsMenu: (rect: DOMRect) => openMenu("cells", rect),
    appendRow: () => geometry.value && runAndSync(() => getEditor().chain().focus().setTextSelection(geometry.value!.lastCellPos).addRowAfter().run()),
    appendColumn: () => geometry.value && runAndSync(() => getEditor().chain().focus().setTextSelection(geometry.value!.lastCellPos).addColumnAfter().run()),
    moveRow: (delta: -1 | 1) => geometry.value?.row && runAndSync(() => moveTableRowBy(getEditor(), geometry.value!.tablePos, geometry.value!.row!.index, delta)),
    moveColumn: (delta: -1 | 1) => geometry.value?.col && runAndSync(() => moveTableColumnBy(getEditor(), geometry.value!.tablePos, geometry.value!.col!.index, delta)),
    duplicateRow: () => geometry.value?.row && runAndSync(() => duplicateTableRow(getEditor(), geometry.value!.tablePos, geometry.value!.row!.index)),
    duplicateColumn: () => geometry.value?.col && runAndSync(() => duplicateTableColumn(getEditor(), geometry.value!.tablePos, geometry.value!.col!.index)),
    sortRow: (dir: SortDirection) => geometry.value?.row && runAndSync(() => sortTableRow(getEditor(), geometry.value!.tablePos, geometry.value!.row!.index, dir)),
    sortColumn: (dir: SortDirection) => geometry.value?.col && runAndSync(() => sortTableColumn(getEditor(), geometry.value!.tablePos, geometry.value!.col!.index, dir)),
    setTone: (tone: TableCellTone | null) => runAndSync(() => applyTableCellTone(getEditor(), tone)),
    setAlign: (align: TableCellAlignment) => runAndSync(() => applyTableCellAlignment(getEditor(), align)),
    clearCells: () => runAndSync(() => clearTableCells(getEditor())),
    execCommand: (fn: (editor: Editor) => void) => runAndSync(() => fn(getEditor())),
  };
}
