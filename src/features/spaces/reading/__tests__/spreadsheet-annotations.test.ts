import { describe, expect, it } from "vitest";

import type { SpaceNodeAnnotation } from "../../canvas/host/annotations/annotation-operations";
import { cellDecorationKey, indexSheetAnnotations, parseSpreadsheetRange } from "../spreadsheet-annotations";

const COLUMNS = ["A", "B", "C", "D"] as const;
const ROWS = [{ rowLabel: "1" }, { rowLabel: "2" }, { rowLabel: "3" }, { rowLabel: "4" }] as const;

interface SheetAnnotationSpec {
  id: string;
  sheet: string;
  range: string;
  kind: "highlight" | "comment";
  body?: string;
  color?: string;
}

function sheetAnnotation(spec: SheetAnnotationSpec): SpaceNodeAnnotation {
  return {
    id: spec.id,
    spaceId: "space-1",
    nodeId: "sheet-node-1",
    sourceRevision: "rev-1",
    kind: spec.kind,
    locator: { sourceRevision: "rev-1", location: { kind: "sheet", sheet: spec.sheet, range: spec.range } },
    quote: "42",
    body: spec.body ?? "",
    style: { color: spec.color ?? "#FEF08A" },
    promotedNodeId: null,
    actorKind: "human",
    actorId: null,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("spreadsheet-annotations", () => {
  it("parses single cells, rectangular ranges, reversed ranges, and rejects invalid refs", () => {
    expect(parseSpreadsheetRange("B2", COLUMNS, ROWS)).toEqual({ r0: 1, r1: 1, c0: 1, c1: 1 });
    expect(parseSpreadsheetRange("a1:c3", COLUMNS, ROWS)).toEqual({ r0: 0, r1: 2, c0: 0, c1: 2 });
    expect(parseSpreadsheetRange("D4:B2", COLUMNS, ROWS)).toEqual({ r0: 1, r1: 3, c0: 1, c1: 3 });
    expect(parseSpreadsheetRange("Z9", COLUMNS, ROWS)).toBeUndefined();
    expect(parseSpreadsheetRange("invalid", COLUMNS, ROWS)).toBeUndefined();
  });

  it("projects per-cell highlight tints and top-right comment corners for the active sheet only", () => {
    const highlight = sheetAnnotation({
      id: "a1",
      sheet: "Summary",
      range: "A1:B2",
      kind: "highlight",
      color: "#BBF7D0",
    });
    const comment = sheetAnnotation({
      id: "a2",
      sheet: "Summary",
      range: "B2:C3",
      kind: "comment",
      body: "Verify margin",
      color: "#BFDBFE",
    });
    const otherSheet = sheetAnnotation({
      id: "a3",
      sheet: "Details",
      range: "A1",
      kind: "highlight",
      color: "#FBCFE8",
    });

    const cells = indexSheetAnnotations("Summary", COLUMNS, ROWS, [highlight, comment, otherSheet]);
    expect(cells.get(cellDecorationKey(0, 0))?.primaryAnnotation.id).toBe("a1");
    expect(cells.get(cellDecorationKey(0, 0))?.commentAnnotation).toBeUndefined();
    expect(cells.get(cellDecorationKey(1, 2))?.commentAnnotation?.id).toBe("a2");
    expect(cells.get(cellDecorationKey(2, 2))?.commentAnnotation).toBeUndefined();
    expect(cells.get(cellDecorationKey(1, 1))?.primaryAnnotation.id).toBe("a2");
    expect(cells.size).toBe(7);
  });
});
