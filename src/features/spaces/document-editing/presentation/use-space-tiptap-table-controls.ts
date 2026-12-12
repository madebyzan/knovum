import type { Editor } from "@tiptap/vue-3";
import { useEventListener, useRafFn, useTimeoutFn } from "@vueuse/core";
import { shallowRef, watch } from "vue";

import type { TableCellAlignment, TableCellTone } from "../../rich-text/tiptap-table-schema";
import {
  applyTableCellAlignment,
  applyTableCellTone,
  clearTableCells,
  moveTableColumnBy,
  moveTableRowBy,
  selectTableColumn,
  selectTableRow,
  sortTableColumn,
  sortTableRow,
  type SortDirection,
} from "../table-operations";
import { measureTableGeometry, type TableControlGeometry } from "./table-geometry";

type TableMenuKind = "row" | "col" | "cells";

export interface TableMenuAnchor {
  readonly kind: TableMenuKind;
  readonly left: number;
  readonly top: number;
}

const HOVER_BRIDGE_PX = 36;
const HIDE_DELAY_MS = 160;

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

export function useSpaceTiptapTableControls(
  getEditor: () => Editor,
  getHost: () => HTMLElement | null,
) {
  const geometry = shallowRef<TableControlGeometry | null>(null);
  const menu = shallowRef<TableMenuAnchor | null>(null);
  let activeTableEl: HTMLTableElement | null = null;
  let activeCellEl: HTMLTableCellElement | null = null;
  let pendingTask: (() => void) | undefined;

  const hideTimeout = useTimeoutFn(
    () => {
      if (!menu.value && !getEditor().isActive("table")) geometry.value = null;
    },
    HIDE_DELAY_MS,
    { immediate: false },
  );

  const runRaf = useRafFn(
    () => {
      const task = pendingTask;
      pendingTask = undefined;
      task?.();
    },
    { immediate: false, once: true },
  );

  function scheduleRun(task: () => void) {
    pendingTask = task;
    runRaf.resume();
  }

  function cancelHide() {
    hideTimeout.stop();
  }

  function closeMenu() {
    menu.value = null;
  }

  function syncGeometry(tableEl: HTMLTableElement | null, cellEl: HTMLTableCellElement | null) {
    const editor = getEditor();
    const host = getHost();
    if (!host || !tableEl || !editor.isEditable || editor.isDestroyed) {
      geometry.value = null;
      return;
    }
    activeTableEl = tableEl;
    activeCellEl = cellEl;
    geometry.value = measureTableGeometry(editor, host, tableEl, cellEl);
  }

  function syncFromSelection() {
    const editor = getEditor();
    if (editor.isDestroyed || !editor.isActive("table")) return;
    const cell = resolveSelectionCell(editor);
    const table = (cell?.closest("table") as HTMLTableElement | null) ?? activeTableEl;
    syncGeometry(table, cell ?? activeCellEl);
  }

  const onPointerMove = (event: PointerEvent) => {
    if (event.buttons !== 0 || menu.value) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("[data-table-control]")) {
      cancelHide();
      return;
    }
    const cell = target?.closest(".tableWrapper td, .tableWrapper th") as HTMLTableCellElement | null;
    const table = (cell?.closest("table") ??
      target?.closest(".tableWrapper table")) as HTMLTableElement | null;
    if (table) {
      cancelHide();
      scheduleRun(() => syncGeometry(table, cell ?? activeCellEl));
      return;
    }
    const host = getHost();
    if (host && geometry.value && isPointerNearTable(event, host, geometry.value)) cancelHide();
    else if (!getEditor().isActive("table") && !hideTimeout.isPending.value) hideTimeout.start();
  };

  useEventListener(getHost, "pointermove", onPointerMove, { passive: true });
  useEventListener(
    getHost,
    "pointerleave",
    () => {
      if (!menu.value && !getEditor().isActive("table") && !hideTimeout.isPending.value) {
        hideTimeout.start();
      }
    },
    { passive: true },
  );

  watch(
    () => getEditor(),
    (editor, _prev, cleanup) => {
      const onTransaction = ({
        transaction,
      }: {
        transaction: { docChanged: boolean; selectionSet: boolean };
      }) => {
        if (!transaction.docChanged && !transaction.selectionSet) return;
        if (editor.isActive("table")) {
          cancelHide();
          scheduleRun(syncFromSelection);
        } else {
          closeMenu();
          geometry.value = null;
        }
      };
      editor.on("transaction", onTransaction);
      cleanup(() => editor.off("transaction", onTransaction));
    },
    { immediate: true },
  );

  function openRowMenu(anchorRect: DOMRect) {
    const geo = geometry.value;
    if (!geo?.row) return;
    if (menu.value?.kind === "row") {
      closeMenu();
      return;
    }
    selectTableRow(getEditor(), geo.tablePos, geo.row.index);
    menu.value = { kind: "row", left: anchorRect.right + 6, top: anchorRect.top };
  }

  function openColMenu(anchorRect: DOMRect) {
    const geo = geometry.value;
    if (!geo?.col) return;
    if (menu.value?.kind === "col") {
      closeMenu();
      return;
    }
    selectTableColumn(getEditor(), geo.tablePos, geo.col.index);
    menu.value = { kind: "col", left: anchorRect.left, top: anchorRect.bottom + 6 };
  }

  function openCellsMenu(anchorRect: DOMRect) {
    if (menu.value?.kind === "cells") {
      closeMenu();
      return;
    }
    menu.value = { kind: "cells", left: anchorRect.right + 8, top: anchorRect.top };
  }

  function runAndSync(action: () => void) {
    action();
    closeMenu();
    scheduleRun(syncFromSelection);
  }

  return {
    geometry,
    menu,
    cancelHide,
    closeMenu,
    openRowMenu,
    openColMenu,
    openCellsMenu,
    appendRow: () => {
      const geo = geometry.value;
      if (!geo) return;
      runAndSync(() => getEditor().chain().focus().setTextSelection(geo.lastCellPos).addRowAfter().run());
    },
    appendColumn: () => {
      const geo = geometry.value;
      if (!geo) return;
      runAndSync(() => getEditor().chain().focus().setTextSelection(geo.lastCellPos).addColumnAfter().run());
    },
    moveRow: (delta: -1 | 1) => {
      const geo = geometry.value;
      if (geo?.row) runAndSync(() => moveTableRowBy(getEditor(), geo.tablePos, geo.row!.index, delta));
    },
    moveColumn: (delta: -1 | 1) => {
      const geo = geometry.value;
      if (geo?.col) runAndSync(() => moveTableColumnBy(getEditor(), geo.tablePos, geo.col!.index, delta));
    },
    sortRow: (dir: SortDirection) => {
      const geo = geometry.value;
      if (geo?.row) runAndSync(() => sortTableRow(getEditor(), geo.tablePos, geo.row!.index, dir));
    },
    sortColumn: (dir: SortDirection) => {
      const geo = geometry.value;
      if (geo?.col) runAndSync(() => sortTableColumn(getEditor(), geo.tablePos, geo.col!.index, dir));
    },
    setTone: (tone: TableCellTone | null) => runAndSync(() => applyTableCellTone(getEditor(), tone)),
    setAlign: (align: TableCellAlignment) => runAndSync(() => applyTableCellAlignment(getEditor(), align)),
    clearCells: () => runAndSync(() => clearTableCells(getEditor())),
    execCommand: (fn: (editor: Editor) => void) => runAndSync(() => fn(getEditor())),
  };
}
