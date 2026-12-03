import type { TiptapJsonNode } from "../document-editing/tiptap-document";

export interface ReaderOutlineHeading {
  index: number;
  level: number;
  text: string;
}

const ATX_HEADING = /^(#{1,4})\s+(.+?)\s*#*$/u;
const FENCE_TOGGLE = /^(?:```|~~~)/u;

/** Extracts top-level ATX headings from Markdown source, skipping fenced code blocks. */
export function extractMarkdownHeadings(markdown: string): readonly ReaderOutlineHeading[] {
  const headings: ReaderOutlineHeading[] = [];
  let inFence = false;
  for (const line of markdown.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (FENCE_TOGGLE.test(trimmed)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = ATX_HEADING.exec(trimmed);
    if (!match) continue;
    const text = match[2]!.trim();
    if (text) headings.push({ index: headings.length, level: match[1]!.length, text });
  }
  return headings;
}

function collectNodeText(node: TiptapJsonNode): string {
  if (typeof node.text === "string") return node.text;
  if (!Array.isArray(node.content)) return "";
  return node.content.map(collectNodeText).join("");
}

/** Extracts heading nodes from a TipTap JSON document for reader TOC navigation. */
export function extractTiptapHeadings(content: TiptapJsonNode): readonly ReaderOutlineHeading[] {
  const headings: ReaderOutlineHeading[] = [];
  const walk = (node: TiptapJsonNode) => {
    if (node.type === "heading") {
      const level = typeof node.attrs?.level === "number" ? node.attrs.level : 1;
      const text = collectNodeText(node).trim();
      if (text && level <= 4) headings.push({ index: headings.length, level, text });
      return;
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(content);
  return headings;
}
