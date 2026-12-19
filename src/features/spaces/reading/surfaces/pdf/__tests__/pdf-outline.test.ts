import { describe, expect, it } from "vitest";

import { pdfBookmarksToOutlineItems, resolveActivePdfBookmarkId, type PdfBookmark } from "../pdf-outline";

const SAMPLE_BOOKMARKS: readonly PdfBookmark[] = [
  { title: "Overview", page: 1, level: 0 },
  { title: "Key Threads", page: 1, level: 1 },
  { title: "Timeline", page: 2, level: 0 },
  { title: "Limitations", page: 4, level: 0 },
];

describe("pdf outline projection", () => {
  it("projects multi-entry PDF bookmarks into UiOutlineRail items with page metadata", () => {
    expect(pdfBookmarksToOutlineItems(SAMPLE_BOOKMARKS)).toEqual([
      { id: "0", label: "Overview", level: 1, secondaryLabel: "p.1" },
      { id: "1", label: "Key Threads", level: 2, secondaryLabel: "p.1" },
      { id: "2", label: "Timeline", level: 1, secondaryLabel: "p.2" },
      { id: "3", label: "Limitations", level: 1, secondaryLabel: "p.4" },
    ]);
  });

  it("hides the outline rail when fewer than two bookmarks exist", () => {
    expect(pdfBookmarksToOutlineItems([])).toEqual([]);
    expect(pdfBookmarksToOutlineItems([{ title: "Only One", page: 1, level: 0 }])).toEqual([]);
    expect(resolveActivePdfBookmarkId([{ title: "Only One", page: 1, level: 0 }], 1)).toBeUndefined();
  });

  it("resolves the active bookmark for exact, multi-page, and cover pages", () => {
    expect(resolveActivePdfBookmarkId(SAMPLE_BOOKMARKS, 1)).toBe("0");
    expect(resolveActivePdfBookmarkId(SAMPLE_BOOKMARKS, 2)).toBe("2");
    expect(resolveActivePdfBookmarkId(SAMPLE_BOOKMARKS, 3)).toBe("2");
    expect(resolveActivePdfBookmarkId(SAMPLE_BOOKMARKS, 4)).toBe("3");
    expect(resolveActivePdfBookmarkId(SAMPLE_BOOKMARKS, 6)).toBe("3");

    const afterCover: readonly PdfBookmark[] = [
      { title: "Chapter 1", page: 2, level: 0 },
      { title: "Chapter 2", page: 5, level: 0 },
    ];
    expect(resolveActivePdfBookmarkId(afterCover, 1)).toBe("0");
  });
});
