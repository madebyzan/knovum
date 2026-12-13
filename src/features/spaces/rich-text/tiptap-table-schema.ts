import { TableCell, TableHeader, TableKit } from "@tiptap/extension-table";

import { TableCellClickGuard, TableResizeGuard } from "./tiptap-table-click-guard";

export const TABLE_CELL_TONES = ["gray", "yellow", "green", "blue", "purple", "pink", "red"] as const;
export type TableCellTone = (typeof TABLE_CELL_TONES)[number];

export const TABLE_CELL_ALIGNMENTS = ["left", "center", "right"] as const;
export type TableCellAlignment = (typeof TABLE_CELL_ALIGNMENTS)[number];

const CELL_TONE_SET = new Set<string>(TABLE_CELL_TONES);
const CELL_ALIGN_SET = new Set<string>(TABLE_CELL_ALIGNMENTS);

function normalizeTableCellTone(value: unknown): TableCellTone | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return CELL_TONE_SET.has(normalized) ? (normalized as TableCellTone) : null;
}

function normalizeTableCellAlignment(value: unknown): TableCellAlignment | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return CELL_ALIGN_SET.has(normalized) ? (normalized as TableCellAlignment) : null;
}

function createTableCellAttributes() {
  return {
    backgroundColor: {
      default: null as TableCellTone | null,
      parseHTML: (element: HTMLElement) =>
        normalizeTableCellTone(element.getAttribute("data-bg-color")),
      renderHTML: (attributes: Record<string, unknown>) => {
        const tone = normalizeTableCellTone(attributes.backgroundColor);
        return tone ? { "data-bg-color": tone } : {};
      },
    },
    textAlign: {
      default: null as TableCellAlignment | null,
      parseHTML: (element: HTMLElement) =>
        normalizeTableCellAlignment(
          element.getAttribute("data-align") ?? element.style.textAlign ?? element.getAttribute("align"),
        ),
      renderHTML: (attributes: Record<string, unknown>) => {
        const align = normalizeTableCellAlignment(attributes.textAlign);
        return align ? { "data-align": align, style: `text-align: ${align}` } : {};
      },
    },
  };
}

const SpaceTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...createTableCellAttributes(),
    };
  },
});

const SpaceTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...createTableCellAttributes(),
    };
  },
});

export function createSpaceTableExtensions(interactiveSurface: boolean) {
  return [
    ...(interactiveSurface ? [TableResizeGuard] : []),
    TableKit.configure({
      table: interactiveSurface
        ? { resizable: true, lastColumnResizable: true, cellMinWidth: 80, handleWidth: 4 }
        : {},
      tableCell: false,
      tableHeader: false,
    }),
    SpaceTableCell,
    SpaceTableHeader,
    ...(interactiveSurface ? [TableCellClickGuard] : []),
  ];
}
