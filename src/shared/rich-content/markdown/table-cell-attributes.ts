export const TABLE_CELL_TONES = ["gray", "yellow", "green", "blue", "purple", "pink", "red"] as const;
export type TableCellTone = (typeof TABLE_CELL_TONES)[number];

export const TABLE_CELL_ALIGNMENTS = ["left", "center", "right"] as const;
export type TableCellAlignment = (typeof TABLE_CELL_ALIGNMENTS)[number];

const CELL_TONE_SET = new Set<string>(TABLE_CELL_TONES);
const CELL_ALIGN_SET = new Set<string>(TABLE_CELL_ALIGNMENTS);
const LEADING_CELL_META_REGEX = /^[ \t]*<!--\s*(bg|align):([a-z]+)\s*-->[ \t]*/i;

interface ParsedTableCellAttributes {
  readonly backgroundColor: TableCellTone | null;
  readonly textAlign: TableCellAlignment | null;
  readonly text: string;
}

export function normalizeTableCellTone(value: unknown): TableCellTone | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return CELL_TONE_SET.has(normalized) ? (normalized as TableCellTone) : null;
}

export function normalizeTableCellAlignment(value: unknown): TableCellAlignment | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return CELL_ALIGN_SET.has(normalized) ? (normalized as TableCellAlignment) : null;
}

/** Strips leading `<!-- bg:tone -->` / `<!-- align:dir -->` markers from Markdown table cell text. */
export function parseTableCellAttributePrefix(raw: string): ParsedTableCellAttributes {
  let remaining = raw;
  let backgroundColor: TableCellTone | null = null;
  let textAlign: TableCellAlignment | null = null;

  for (
    let match = LEADING_CELL_META_REGEX.exec(remaining);
    match;
    match = LEADING_CELL_META_REGEX.exec(remaining)
  ) {
    const key = match[1]!.toLowerCase();
    const value = match[2]!;
    if (key === "bg") {
      const tone = normalizeTableCellTone(value);
      if (!tone) break;
      backgroundColor = tone;
    } else {
      const align = normalizeTableCellAlignment(value);
      if (!align) break;
      textAlign = align;
    }
    remaining = remaining.slice(match[0].length);
  }

  return { backgroundColor, textAlign, text: remaining };
}

/** Formats leading HTML-comment attributes prefix for Markdown table cell serialization. */
export function formatTableCellAttributePrefix(
  backgroundColor: TableCellTone | null,
  textAlign: TableCellAlignment | null,
): string {
  const parts: string[] = [];
  if (backgroundColor) parts.push(`<!-- bg:${backgroundColor} -->`);
  if (textAlign) parts.push(`<!-- align:${textAlign} -->`);
  return parts.join("");
}
