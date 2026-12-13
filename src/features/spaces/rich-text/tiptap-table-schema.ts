import type { JSONContent, MarkdownParseHelpers, MarkdownRendererHelpers, MarkdownToken } from "@tiptap/core";
import { Table, TableCell, TableHeader, TableKit } from "@tiptap/extension-table";

import {
  formatTableCellMetaPrefix,
  normalizeTableCellAlignment,
  normalizeTableCellTone,
  parseTableCellMetaPrefix,
  TABLE_CELL_ALIGNMENTS,
  TABLE_CELL_TONES,
  type TableCellAlignment,
  type TableCellTone,
} from "../../../shared/rich-content/table-cell-meta";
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

function extractLeadingCellMeta(tokens: readonly MarkdownToken[]): {
  backgroundColor: TableCellTone | null;
  textAlign: TableCellAlignment | null;
  remaining: MarkdownToken[];
} {
  let backgroundColor: TableCellTone | null = null;
  let textAlign: TableCellAlignment | null = null;
  const remaining: MarkdownToken[] = [];
  let scanningPrefix = true;

  for (const token of tokens) {
    if (!scanningPrefix || (token.type !== "html" && token.type !== "text")) {
      scanningPrefix = false;
      remaining.push(token);
      continue;
    }
    const rawText = typeof token.text === "string" ? token.text : String(token.raw ?? "");
    const parsed = parseTableCellMetaPrefix(rawText);
    if (!parsed.backgroundColor && !parsed.textAlign) {
      if (rawText.trim()) scanningPrefix = false;
      remaining.push(token);
      continue;
    }
    backgroundColor = parsed.backgroundColor ?? backgroundColor;
    textAlign = parsed.textAlign ?? textAlign;
    if (parsed.text) {
      remaining.push({ ...token, raw: parsed.text, text: parsed.text });
      if (parsed.text.trim()) scanningPrefix = false;
    }
  }

  return { backgroundColor, textAlign, remaining };
}

function parseMarkedTableCell(
  cell: MarkedTableCellToken,
  cellType: "tableHeader" | "tableCell",
  columnAlign: TableCellAlignment | null,
  helpers: MarkdownParseHelpers,
): JSONContent {
  const sourceTokens = cell.tokens ?? [];
  const { backgroundColor, textAlign, remaining } = extractLeadingCellMeta(sourceTokens);
  const fallbackMeta = sourceTokens.length ? null : parseTableCellMetaPrefix(cell.text ?? "");
  const finalBg = backgroundColor ?? fallbackMeta?.backgroundColor ?? null;
  const finalAlign = textAlign ?? fallbackMeta?.textAlign ?? columnAlign;
  const inlineNodes = remaining.length ? helpers.parseInline(remaining) : [];
  const attrs: Record<string, unknown> = {};
  if (finalBg) attrs.backgroundColor = finalBg;
  if (finalAlign) attrs.textAlign = finalAlign;
  return helpers.createNode(cellType, attrs, [helpers.createNode("paragraph", undefined, inlineNodes)]);
}

function resolveColumnAlignments(rows: readonly JSONContent[], colCount: number): Array<TableCellAlignment | null> {
  const aligns: Array<TableCellAlignment | null> = [];
  for (let col = 0; col < colCount; col += 1) {
    let shared: TableCellAlignment | null | "mixed" = null;
    for (const row of rows) {
      const cell = row.content?.[col];
      const align = normalizeTableCellAlignment(cell?.attrs?.textAlign);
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
  const prefix = formatTableCellMetaPrefix(bg, alignOverride);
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
    const bodyLines = rows
      .slice(1)
      .map((row) => formatMarkdownRow(row, colCount, columnAligns, helpers));
    return [headerLine, dividerLine, ...bodyLines].join("\n");
  },
});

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
      table: false,
      tableCell: false,
      tableHeader: false,
    }),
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
