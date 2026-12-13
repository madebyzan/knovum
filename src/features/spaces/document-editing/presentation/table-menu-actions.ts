import {
  ArrowDown,
  ArrowDownAZ,
  ArrowDownZA,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Combine,
  Copy,
  PanelLeft,
  PanelTop,
  Plus,
  Split,
} from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import type { Component } from "vue";

import type { SortDirection } from "../table-operations";
import type { TableControlGeometry } from "./table-geometry";
import type { TableMenuAnchor } from "./use-space-tiptap-table-controls";

interface TableMenuAction {
  readonly id: string;
  readonly labelKey: string;
  readonly icon: Component;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly dividerBefore?: boolean;
  readonly run: () => void;
}

interface TableMenuActionHandlers {
  readonly moveRow: (delta: -1 | 1) => void;
  readonly moveColumn: (delta: -1 | 1) => void;
  readonly duplicateRow: () => void;
  readonly duplicateColumn: () => void;
  readonly sortRow: (direction: SortDirection) => void;
  readonly sortColumn: (direction: SortDirection) => void;
  readonly runCommand: (command: (editor: Editor) => void) => void;
}

function buildRowMenuActions(
  geo: TableControlGeometry,
  handlers: TableMenuActionHandlers,
): readonly TableMenuAction[] {
  const index = geo.row?.index ?? 0;
  return [
    ...(index === 0
      ? [
          {
            id: "header-row",
            labelKey: "spaces.richtext.table.toggleHeaderRow",
            icon: PanelTop,
            active: Boolean(geo.row?.isHeader),
            run: () => handlers.runCommand((e) => e.chain().focus().toggleHeaderRow().run()),
          },
        ]
      : []),
    {
      id: "move-up",
      labelKey: "spaces.richtext.table.moveRowUp",
      icon: ArrowUp,
      disabled: index <= 0,
      run: () => handlers.moveRow(-1),
    },
    {
      id: "move-down",
      labelKey: "spaces.richtext.table.moveRowDown",
      icon: ArrowDown,
      disabled: index >= geo.rowCount - 1,
      run: () => handlers.moveRow(1),
    },
    {
      id: "add-before",
      labelKey: "spaces.richtext.table.addRowBefore",
      icon: Plus,
      dividerBefore: true,
      run: () => handlers.runCommand((e) => e.chain().focus().addRowBefore().run()),
    },
    {
      id: "add-after",
      labelKey: "spaces.richtext.table.addRowAfter",
      icon: Plus,
      run: () => handlers.runCommand((e) => e.chain().focus().addRowAfter().run()),
    },
    {
      id: "duplicate",
      labelKey: "spaces.richtext.table.duplicateRow",
      icon: Copy,
      run: handlers.duplicateRow,
    },
    {
      id: "sort-asc",
      labelKey: "spaces.richtext.table.sortRowAsc",
      icon: ArrowDownAZ,
      dividerBefore: true,
      run: () => handlers.sortRow("asc"),
    },
    {
      id: "sort-desc",
      labelKey: "spaces.richtext.table.sortRowDesc",
      icon: ArrowDownZA,
      run: () => handlers.sortRow("desc"),
    },
  ];
}

function buildColMenuActions(
  geo: TableControlGeometry,
  handlers: TableMenuActionHandlers,
): readonly TableMenuAction[] {
  const index = geo.col?.index ?? 0;
  return [
    {
      id: "header-col",
      labelKey: "spaces.richtext.table.toggleHeaderColumn",
      icon: PanelLeft,
      active: Boolean(geo.col?.isHeader),
      run: () => handlers.runCommand((e) => e.chain().focus().toggleHeaderColumn().run()),
    },
    {
      id: "move-left",
      labelKey: "spaces.richtext.table.moveColumnLeft",
      icon: ArrowLeft,
      disabled: index <= 0,
      run: () => handlers.moveColumn(-1),
    },
    {
      id: "move-right",
      labelKey: "spaces.richtext.table.moveColumnRight",
      icon: ArrowRight,
      disabled: index >= geo.colCount - 1,
      run: () => handlers.moveColumn(1),
    },
    {
      id: "add-left",
      labelKey: "spaces.richtext.table.addColumnBefore",
      icon: Plus,
      dividerBefore: true,
      run: () => handlers.runCommand((e) => e.chain().focus().addColumnBefore().run()),
    },
    {
      id: "add-right",
      labelKey: "spaces.richtext.table.addColumnAfter",
      icon: Plus,
      run: () => handlers.runCommand((e) => e.chain().focus().addColumnAfter().run()),
    },
    {
      id: "duplicate",
      labelKey: "spaces.richtext.table.duplicateColumn",
      icon: Copy,
      run: handlers.duplicateColumn,
    },
    {
      id: "sort-asc",
      labelKey: "spaces.richtext.table.sortColumnAsc",
      icon: ArrowDownAZ,
      dividerBefore: true,
      run: () => handlers.sortColumn("asc"),
    },
    {
      id: "sort-desc",
      labelKey: "spaces.richtext.table.sortColumnDesc",
      icon: ArrowDownZA,
      run: () => handlers.sortColumn("desc"),
    },
  ];
}

export function buildTableMenuActions(
  kind: TableMenuAnchor["kind"],
  geo: TableControlGeometry,
  handlers: TableMenuActionHandlers,
): readonly TableMenuAction[] {
  if (kind === "row") return buildRowMenuActions(geo, handlers);
  if (kind === "col") return buildColMenuActions(geo, handlers);
  const actions: TableMenuAction[] = [];
  if (geo.cellSelection?.canMerge) {
    actions.push({
      id: "merge",
      labelKey: "spaces.richtext.table.mergeCells",
      icon: Combine,
      run: () => handlers.runCommand((e) => e.chain().focus().mergeCells().run()),
    });
  }
  if (geo.cellSelection?.canSplit) {
    actions.push({
      id: "split",
      labelKey: "spaces.richtext.table.splitCell",
      icon: Split,
      run: () => handlers.runCommand((e) => e.chain().focus().splitCell().run()),
    });
  }
  return actions;
}
