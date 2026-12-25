export interface MarkdownEditResult {
  readonly nextValue: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
}

export interface SlashTriggerMatch {
  readonly start: number;
  readonly end: number;
  readonly query: string;
}

export type SlashCommandId =
  | "h2"
  | "h3"
  | "quote"
  | "tip"
  | "note"
  | "warning"
  | "code"
  | "ul"
  | "ol"
  | "hr";

export interface SlashCommandItem {
  readonly id: SlashCommandId;
  readonly label: string;
  readonly syntax: string;
  readonly keywords: readonly string[];
}

export const SLASH_COMMANDS: readonly SlashCommandItem[] = [
  { id: "h2", label: "二级标题", syntax: "##", keywords: ["h2", "heading", "biaoti", "标题", "二级"] },
  { id: "h3", label: "三级标题", syntax: "###", keywords: ["h3", "subheading", "biaoti", "标题", "三级"] },
  { id: "quote", label: "引用", syntax: ">", keywords: ["quote", "blockquote", "yinyong", "引用"] },
  { id: "tip", label: "建议提示框", syntax: "[!TIP]", keywords: ["tip", "callout", "jianyi", "建议", "提示"] },
  { id: "note", label: "说明提示框", syntax: "[!NOTE]", keywords: ["note", "callout", "shuoming", "说明", "注释"] },
  { id: "warning", label: "注意提示框", syntax: "[!WARNING]", keywords: ["warn", "warning", "zhuyi", "注意", "风险"] },
  { id: "code", label: "代码块", syntax: "```", keywords: ["code", "fence", "daima", "代码"] },
  { id: "ul", label: "无序列表", syntax: "-", keywords: ["ul", "list", "bullet", "liebiao", "列表", "无序"] },
  { id: "ol", label: "有序列表", syntax: "1.", keywords: ["ol", "number", "liebiao", "列表", "有序"] },
  { id: "hr", label: "分割线", syntax: "---", keywords: ["hr", "divider", "line", "fengexian", "分割线"] },
];

export function filterSlashCommands(query: string): readonly SlashCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter(
    (item) =>
      item.id.includes(q) ||
      item.label.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.includes(q)),
  );
}

export function toggleInlineWrap(
  text: string,
  selStart: number,
  selEnd: number,
  open: string,
  close: string,
  placeholder = "",
): MarkdownEditResult {
  const start = Math.max(0, Math.min(selStart, text.length));
  const end = Math.max(start, Math.min(selEnd, text.length));
  const selected = text.slice(start, end);

  if (
    selected.length >= open.length + close.length &&
    selected.startsWith(open) &&
    selected.endsWith(close)
  ) {
    const inner = selected.slice(open.length, selected.length - close.length);
    return {
      nextValue: `${text.slice(0, start)}${inner}${text.slice(end)}`,
      selectionStart: start,
      selectionEnd: start + inner.length,
    };
  }

  const beforeMatches = start >= open.length && text.slice(start - open.length, start) === open;
  const afterMatches = text.slice(end, end + close.length) === close;
  if (beforeMatches && afterMatches) {
    return {
      nextValue: `${text.slice(0, start - open.length)}${selected}${text.slice(end + close.length)}`,
      selectionStart: start - open.length,
      selectionEnd: end - open.length,
    };
  }

  const content = selected || placeholder;
  const nextValue = `${text.slice(0, start)}${open}${content}${close}${text.slice(end)}`;
  return {
    nextValue,
    selectionStart: start + open.length,
    selectionEnd: start + open.length + content.length,
  };
}

export function toggleLinePrefix(
  text: string,
  selStart: number,
  selEnd: number,
  prefix: string,
): MarkdownEditResult {
  const start = Math.max(0, Math.min(selStart, text.length));
  const end = Math.max(start, Math.min(selEnd, text.length));
  const lineStart = text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const rawLineEnd = text.indexOf("\n", end);
  const lineEnd = rawLineEnd === -1 ? text.length : rawLineEnd;

  const block = text.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const isHeading = /^#{1,6}\s$/u.test(prefix);
  const allHavePrefix = lines.every((line) => line.startsWith(prefix));

  const nextLines = lines.map((line) => {
    if (allHavePrefix) return line.slice(prefix.length);
    if (isHeading) return `${prefix}${line.replace(/^#{1,6}\s+/u, "")}`;
    return `${prefix}${line}`;
  });

  const replaced = nextLines.join("\n");
  const nextValue = `${text.slice(0, lineStart)}${replaced}${text.slice(lineEnd)}`;
  return {
    nextValue,
    selectionStart: lineStart,
    selectionEnd: lineStart + replaced.length,
  };
}

export function detectSlashCommand(text: string, caretPos: number): SlashTriggerMatch | null {
  const pos = Math.max(0, Math.min(caretPos, text.length));
  const lineStart = text.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
  const beforeCaret = text.slice(lineStart, pos);
  const match = /^\s*\/([A-Za-z0-9\u4E00-\u9FFF]*)$/u.exec(beforeCaret);
  if (!match) return null;
  const slashIndex = lineStart + beforeCaret.lastIndexOf("/");
  return { start: slashIndex, end: pos, query: match[1] ?? "" };
}

export function applySlashCommand(
  text: string,
  range: Pick<SlashTriggerMatch, "start" | "end">,
  commandId: SlashCommandId,
): MarkdownEditResult {
  const before = text.slice(0, range.start);
  const after = text.slice(range.end);

  const insert = (snippet: string, caretOffset: number): MarkdownEditResult => ({
    nextValue: `${before}${snippet}${after}`,
    selectionStart: range.start + caretOffset,
    selectionEnd: range.start + caretOffset,
  });

  switch (commandId) {
    case "h2":
      return insert("## ", 3);
    case "h3":
      return insert("### ", 4);
    case "quote":
      return insert("> ", 2);
    case "tip":
      return insert("> [!TIP]\n> ", 11);
    case "note":
      return insert("> [!NOTE]\n> ", 12);
    case "warning":
      return insert("> [!WARNING]\n> ", 15);
    case "code":
      return insert("```ts\n\n```", 6);
    case "ul":
      return insert("- ", 2);
    case "ol":
      return insert("1. ", 3);
    case "hr":
      return insert("---\n\n", 5);
  }
}
