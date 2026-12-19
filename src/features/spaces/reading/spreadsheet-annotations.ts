import type { SpaceNodeAnnotation } from "../canvas/host/annotations/annotation-operations";
import { DEFAULT_HIGHLIGHT_COLOR, hexToRgba } from "../canvas/host/annotations/annotation-palette";
import type { NormalizedRange } from "./spreadsheet-selection";

const A1_RANGE_PATTERN = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/iu;

export interface SheetCellDecoration {
  backgroundColor: string;
  commentAnnotation?: SpaceNodeAnnotation | undefined;
  primaryAnnotation: SpaceNodeAnnotation;
}

/** Parses an A1 range string (e.g. "B4" or "B4:D12") into visible grid coordinates. */
export function parseSpreadsheetRange(
  range: string | undefined,
  columns: readonly string[],
  rows: readonly { rowLabel: string }[],
): NormalizedRange | undefined {
  if (!range) return undefined;
  const match = A1_RANGE_PATTERN.exec(range.trim());
  if (!match) return undefined;
  const cA = columns.indexOf(match[1]!.toUpperCase());
  const rA = rows.findIndex((row) => row.rowLabel === match[2]!);
  if (cA < 0 || rA < 0) return undefined;
  const endCol = match[3] ? columns.indexOf(match[3].toUpperCase()) : cA;
  const endRow = match[4] ? rows.findIndex((row) => row.rowLabel === match[4]) : rA;
  if (endCol < 0 || endRow < 0) return undefined;
  return {
    r0: Math.min(rA, endRow),
    r1: Math.max(rA, endRow),
    c0: Math.min(cA, endCol),
    c1: Math.max(cA, endCol),
  };
}

/** Projects annotations for a single worksheet onto per-cell visual decorations. */
export function indexSheetAnnotations(
  sheetName: string,
  columns: readonly string[],
  rows: readonly { rowLabel: string }[],
  annotations: readonly SpaceNodeAnnotation[],
): ReadonlyMap<string, SheetCellDecoration> {
  const cells = new Map<string, SheetCellDecoration>();
  for (const annotation of annotations) {
    const loc = annotation.locator.location;
    if (loc.kind !== "sheet" || loc.sheet !== sheetName) continue;
    const bounds = parseSpreadsheetRange(loc.range, columns, rows);
    if (!bounds) continue;
    applyBoundsToCells(cells, annotation, bounds);
  }
  return cells;
}

function applyBoundsToCells(
  cells: Map<string, SheetCellDecoration>,
  annotation: SpaceNodeAnnotation,
  bounds: NormalizedRange,
) {
  const color = annotation.style.color ?? DEFAULT_HIGHLIGHT_COLOR;
  const backgroundColor = hexToRgba(color, 0.34);
  const hasComment = annotation.kind === "comment" || annotation.body.trim().length > 0;
  for (let r = bounds.r0; r <= bounds.r1; r += 1) {
    for (let c = bounds.c0; c <= bounds.c1; c += 1) {
      const key = cellDecorationKey(r, c);
      const prev = cells.get(key);
      const isCorner = hasComment && r === bounds.r0 && c === bounds.c1;
      cells.set(key, {
        backgroundColor,
        primaryAnnotation: annotation,
        commentAnnotation: isCorner ? annotation : prev?.commentAnnotation,
      });
    }
  }
}

export function cellDecorationKey(row: number, col: number): string {
  return `${row}:${col}`;
}
