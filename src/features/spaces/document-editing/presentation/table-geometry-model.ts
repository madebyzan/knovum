import type { Editor } from "@tiptap/vue-3";

export interface TableRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface TableRowAnchor {
  readonly index: number;
  readonly top: number;
  readonly height: number;
  readonly isHeader: boolean;
}

export interface TableColAnchor {
  readonly index: number;
  readonly left: number;
  readonly width: number;
  readonly isHeader: boolean;
}

export interface TableCellSelectionAnchor extends TableRect {
  readonly right: number;
  readonly centerY: number;
  readonly mode: "single" | "multi";
  readonly canMerge: boolean;
  readonly canSplit: boolean;
}

export interface TableControlGeometry {
  readonly tablePos: number;
  readonly tableRect: TableRect;
  readonly lastCellPos: number;
  readonly rowCount: number;
  readonly colCount: number;
  readonly row: TableRowAnchor | null;
  readonly col: TableColAnchor | null;
  readonly cellSelection: TableCellSelectionAnchor | null;
}

export interface MeasureTableGeometryParams {
  readonly editor: Editor;
  readonly host: HTMLElement;
  readonly tableEl: HTMLTableElement;
  readonly hoverCellEl: HTMLTableCellElement | null;
  readonly focusedCellEl: HTMLTableCellElement | null;
}
