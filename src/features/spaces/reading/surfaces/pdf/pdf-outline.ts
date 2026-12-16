import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";

import type { UiOutlineItem } from "../../../../../shared/ui/UiOutlineRail.vue";

const OUTLINE_CHUNK_SIZE = 8;

export interface PdfBookmark {
  title: string;
  page: number;
  level: number;
}

type RawOutlineNode = Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>[number];

interface PendingOutlineNode {
  title: string;
  dest: RawOutlineNode["dest"];
  level: number;
}

function collectNodes(nodes: readonly RawOutlineNode[], level: number, out: PendingOutlineNode[]) {
  for (const node of nodes) {
    if (out.length >= 200) return;
    const title = node.title.trim();
    if (title) out.push({ title, dest: node.dest, level });
    if (node.items.length && level < 3) collectNodes(node.items, level + 1, out);
  }
}

async function resolveDestPage(
  doc: PDFDocumentProxy,
  dest: RawOutlineNode["dest"],
): Promise<number | undefined> {
  try {
    const resolved = typeof dest === "string" ? await doc.getDestination(dest) : dest;
    const ref = Array.isArray(resolved) ? resolved[0] : undefined;
    if (!ref || typeof ref !== "object") return undefined;
    const index = await doc.getPageIndex(ref as Parameters<PDFDocumentProxy["getPageIndex"]>[0]);
    return index + 1;
  } catch {
    return undefined;
  }
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function resolveOutlineChunk(
  doc: PDFDocumentProxy,
  chunk: readonly PendingOutlineNode[],
  signal?: AbortSignal,
): Promise<PdfBookmark[] | undefined> {
  const pages = await Promise.all(chunk.map((item) => resolveDestPage(doc, item.dest)));
  if (signal?.aborted) return undefined;
  const resolved: PdfBookmark[] = [];
  for (let i = 0; i < chunk.length; i += 1) {
    const page = pages[i];
    const item = chunk[i];
    if (page !== undefined && item) {
      resolved.push({ title: item.title, page, level: item.level });
    }
  }
  return resolved;
}

/**
 * Extracts a bounded, flat TOC from a PDF's embedded bookmark tree in small chunks so resolving
 * up to 200 destinations never floods the PDF.js worker queue while visible pages are decoding.
 */
export async function loadPdfOutline(
  doc: PDFDocumentProxy,
  signal?: AbortSignal,
): Promise<readonly PdfBookmark[]> {
  try {
    if (signal?.aborted) return [];
    const outline = await doc.getOutline();
    if (!outline?.length || signal?.aborted) return [];
    const pending: PendingOutlineNode[] = [];
    collectNodes(outline, 0, pending);
    const bookmarks: PdfBookmark[] = [];
    for (let offset = 0; offset < pending.length; offset += OUTLINE_CHUNK_SIZE) {
      if (signal?.aborted) return [];
      const chunk = pending.slice(offset, offset + OUTLINE_CHUNK_SIZE);
      const resolved = await resolveOutlineChunk(doc, chunk, signal);
      if (!resolved) return [];
      bookmarks.push(...resolved);
      if (offset + OUTLINE_CHUNK_SIZE < pending.length) await yieldToMainThread();
    }
    return bookmarks;
  } catch {
    return [];
  }
}

/** Projects PDF bookmarks to the shared floating reader outline rail contract. */
export function pdfBookmarksToOutlineItems(bookmarks: readonly PdfBookmark[]): readonly UiOutlineItem[] {
  if (bookmarks.length <= 1) return [];
  return bookmarks.map((bookmark, index) => ({
    id: String(index),
    label: bookmark.title,
    level: bookmark.level + 1,
    meta: `p.${bookmark.page}`,
  }));
}

/** Resolves the active bookmark index for a 1-based PDF page number. */
export function resolveActivePdfBookmarkId(
  bookmarks: readonly PdfBookmark[],
  currentPage: number,
): string | undefined {
  if (bookmarks.length <= 1) return undefined;
  const exact = bookmarks.findIndex((bookmark) => bookmark.page === currentPage);
  if (exact >= 0) return String(exact);
  const previous = bookmarks.findLastIndex((bookmark) => bookmark.page < currentPage);
  return String(previous >= 0 ? previous : 0);
}
