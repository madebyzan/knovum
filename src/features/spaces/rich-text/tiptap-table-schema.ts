import type { JSONContent, MarkdownParseHelpers, MarkdownRendererHelpers, MarkdownToken } from "@tiptap/core";
import { Table, TableCell, TableHeader, TableKit } from "@tiptap/extension-table";

import {
  formatTableCellAttributePrefix,
  normalizeTableCellAlignment,
  normalizeTableCellTone,
  parseTableCellAttributePrefix,
  TABLE_CELL_ALIGNMENTS,
  TABLE_CELL_TONES,
  type TableCellAlignment,
  type TableCellTone,
} from "../../../shared/rich-content/markdown/table-cell-attributes";
import { TableCellClickGuard, TableResizeGuard } from "./tiptap-table-click-guard";

export { TABLE_CELL_ALIGNMENTS, TABLE_CELL_TONES, type TableCellAlignment, type TableCellTone };

interface MarkedTableCellToken {
  readonly text?: string;
  readonly tokens?: MarkdownToken[];
}

interface MarkedTableToken extends MarkdownToken {
  readonly header?: readonly MarkedTableCellToken[];
  readonly align?: ReadonlyArray<string | null>;
  readonly rows?: ReadonlyArray<readonly MarkedTableCellToken[]>;
}

interface ExtractedCellMeta {
  backgroundColor: TableCellTone | null;
  textAlign: TableCellAlignment | null;
  remaining: MarkdownToken[];
}

function createTableCellAttributes() {
  return {
    backgroundColor: {
      default: null as TableCellTone | null,
      parseHTML: (element: HTMLElement) => normalizeTableCellTone(element.getAttribute("data-bg-color")),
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

function readRawTokenText(token: MarkdownToken): string {
  return typeof token.text === "string" ? token.text : String(token.raw ?? "");
}

function consumePrefixMetaToken(token: MarkdownToken, acc: ExtractedCellMeta): boolean {
  if (token.type !== "html" && token.type !== "text") {
    acc.remaining.push(token);
    return false;
  }
  const rawText = readRawTokenText(token);
  const parsed = parseTableCellAttributePrefix(rawText);
  if (!parsed.backgroundColor && !parsed.textAlign) {
    acc.remaining.push(token);
    return !rawText.trim();
  }
  acc.backgroundColor = parsed.backgroundColor ?? acc.backgroundColor;
  acc.textAlign = parsed.textAlign ?? acc.textAlign;
  if (!parsed.text) return true;
  acc.remaining.push({ ...token, raw: parsed.text, text: parsed.text });
  return !parsed.text.trim();
}

function extractLeadingCellMeta(tokens: readonly MarkdownToken[]): ExtractedCellMeta {
  const acc: ExtractedCellMeta = { backgroundColor: null, textAlign: null, remaining: [] };
  let scanningPrefix = true;
  for (const token of tokens) {
    if (!scanningPrefix) {
      acc.remaining.push(token);
      continue;
    }
    scanningPrefix = consumePrefixMetaToken(token, acc);
  }
  return acc;
}

function parseFallbackCellMeta(cell: MarkedTableCellToken) {
  if (cell.tokens && cell.tokens.length > 0) return { backgroundColor: null, textAlign: null };
  return parseTableCellAttributePrefix(cell.text ?? "");
}

function resolveMarkedCellAttrs(
  cell: MarkedTableCellToken,
  extracted: ExtractedCellMeta,
  columnAlign: TableCellAlignment | null,
): Record<string, unknown> {
  const fallback = parseFallbackCellMeta(cell);
  const bg = extracted.backgroundColor ?? fallback.backgroundColor;
  const align = extracted.textAlign ?? fallback.textAlign ?? columnAlign;
  const attrs: Record<string, unknown> = {};
  if (bg) attrs.backgroundColor = bg;
  if (align) attrs.textAlign = align;
  return attrs;
}

function parseMarkedTableCell(
  cell: MarkedTableCellToken,
  cellType: "tableHeader" | "tableCell",
  columnAlign: TableCellAlignment | null,
  helpers: MarkdownParseHelpers,
): JSONContent {
  const extracted = extractLeadingCellMeta(cell.tokens ?? []);
  const attrs = resolveMarkedCellAttrs(cell, extracted, columnAlign);
  const inlineNodes = extracted.remaining.length ? helpers.parseInline(extracted.remaining) : [];
  return helpers.createNode(cellType, attrs, [helpers.createNode("paragraph", undefined, inlineNodes)]);
}

function resolveColumnAlignments(
  rows: readonly JSONContent[],
  colCount: number,
): Array<TableCellAlignment | null> {
  const aligns: Array<TableCellAlignment | null> = [];
  for (let col = 0; col < colCount; col += 1) {
    let shared: TableCellAlignment | null | "mixed" = null;
    for (const row of rows) {
      const align = normalizeTableCellAlignment(row.content?.[col]?.attrs?.textAlign);
      if (!align) continue;
      if (shared === null) shared = align;
      else if (shared !== align) {
        shared = "mixed";
        break;
      }
    }
    aligns.push(shared === "mixed" ? null : shared);
  }
  return aligns;
}

function formatGfmAlignDivider(align: TableCellAlignment | null): string {
  if (align === "center") return ":---:";
  if (align === "right") return "---:";
  if (align === "left") return ":---";
  return "---";
}

function renderMarkdownCell(
  cell: JSONContent | undefined,
  columnAlign: TableCellAlignment | null,
  helpers: MarkdownRendererHelpers,
): string {
  if (!cell) return "";
  const content = helpers
    .renderChildren(cell.content ?? [], "<br>")
    .replace(/\r?\n/gu, "<br>")
    .replace(/\|/gu, "\\|")
    .trim();
  const bg = normalizeTableCellTone(cell.attrs?.backgroundColor);
  const align = normalizeTableCellAlignment(cell.attrs?.textAlign);
  const alignOverride = align && align !== columnAlign ? align : null;
  const prefix = formatTableCellAttributePrefix(bg, alignOverride);
  if (!prefix) return content;
  return content ? `${prefix} ${content}` : prefix;
}

function formatMarkdownRow(
  row: JSONContent | undefined,
  colCount: number,
  columnAligns: ReadonlyArray<TableCellAlignment | null>,
  helpers: MarkdownRendererHelpers,
): string {
  const cells: string[] = [];
  for (let col = 0; col < colCount; col += 1) {
    cells.push(renderMarkdownCell(row?.content?.[col], columnAligns[col] ?? null, helpers));
  }
  return `| ${cells.join(" | ")} |`;
}

const SpaceTable = Table.extend({
  parseMarkdown(token: MarkdownToken, helpers: MarkdownParseHelpers) {
    const tableToken = token as MarkedTableToken;
    const columnAligns = (tableToken.align ?? []).map((entry) => normalizeTableCellAlignment(entry));
    const rows: JSONContent[] = [];

    if (tableToken.header?.length) {
      const headerCells = tableToken.header.map((cell, col) =>
        parseMarkedTableCell(cell, "tableHeader", columnAligns[col] ?? null, helpers),
      );
      rows.push(helpers.createNode("tableRow", undefined, headerCells));
    }

    for (const bodyRow of tableToken.rows ?? []) {
      const bodyCells = bodyRow.map((cell, col) =>
        parseMarkedTableCell(cell, "tableCell", columnAligns[col] ?? null, helpers),
      );
      rows.push(helpers.createNode("tableRow", undefined, bodyCells));
    }

    return helpers.createNode("table", undefined, rows);
  },

  renderMarkdown(node: JSONContent, helpers: MarkdownRendererHelpers) {
    const rows = node.content ?? [];
    if (!rows.length) return "";
    const colCount = rows.reduce((max, row) => Math.max(max, row.content?.length ?? 0), 0);
    if (colCount === 0) return "";

    const columnAligns = resolveColumnAlignments(rows, colCount);
    const headerLine = formatMarkdownRow(rows[0], colCount, columnAligns, helpers);
    const dividerLine = `| ${columnAligns.map(formatGfmAlignDivider).join(" | ")} |`;
    const bodyLines = rows.slice(1).map((row) => formatMarkdownRow(row, colCount, columnAligns, helpers));
    return [headerLine, dividerLine, ...bodyLines].join("\n");
  },
});

const SpaceTableCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...createTableCellAttributes() };
  },
});

const SpaceTableHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...createTableCellAttributes() };
  },
});

export function createSpaceTableExtensions(mode: "interactive" | "static") {
  const interactiveSurface = mode === "interactive";
  return [
    ...(interactiveSurface ? [TableResizeGuard] : []),
    TableKit.configure({ table: false, tableCell: false, tableHeader: false }),
    SpaceTable.configure(
      interactiveSurface
        ? { resizable: true, lastColumnResizable: true, cellMinWidth: 80, handleWidth: 4 }
        : {},
    ),
    SpaceTableCell,
    SpaceTableHeader,
    ...(interactiveSurface ? [TableCellClickGuard] : []),
  ];
}
